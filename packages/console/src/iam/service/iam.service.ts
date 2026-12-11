/**
 * IAM authorization engine.
 *
 * Roles, grants, scoped/time-boxed bindings and field policies. Implements the
 * Service AuthorizationPort with default deny and explicit DENY precedence.
 */
import { ROLE_CODE } from '../domain/constant/iam.constants.js'
import { randomUUID } from 'node:crypto'
import {
  AuthCodes,
  AuthorizationError,
  CommonCodes,
  ConflictError,
  NotFoundError,
  ScopeError,
  ScopeCodes,
  ValidationError,
  intersectFieldPolicies,
  scopeContains,
  scopeKey,
  type AuthorizationContext,
  type FieldAccess,
  type Predicate,
  type Principal,
  type RequestContext,
  type Scope,
  parseScope,
  type ScopeType,
  type SubjectType
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { defaultScopePolicy, issueAuthorizationContext, type AuthorizationPort, type AuthorizationRequest, type ScopePolicy } from '@comlino/service'
import { assertCanDelegate } from '../manager/grant-delegation.manager.js'
import { ConsoleCodes } from '../../contracts.js'
import type { PermissionGrantEntity } from '../domain/entity/index.js'
import type { GrantEffect, IamEntitySet } from '../domain/types/index.js'

/** Reject unsupported or malformed stored restrictions rather than ignoring them. */
function invalidFieldPolicy(policy: unknown): boolean {
  return policy != null && (typeof policy !== 'object' || Array.isArray(policy) || Object.values(policy).some((value) => value !== 'omit' && value !== 'mask' && value !== 'read'))
}

/** Minimal tenant membership lookup used by authorization. */
export interface MembershipPort {
  findActive(userId: string, tenantId: string): Promise<{ id: string } | undefined>
}

/** Dependencies and entity set for the IAM engine. */
export interface IamServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  db: DatabaseService
  entities: IamEntitySet
  membership?: MembershipPort
  resources: ReadonlySet<string>
  resourceAliases?: ReadonlyMap<string, string>
  scopePolicy?: ScopePolicy
  /** Decision cache TTL; 0 disables caching. */
  cacheTtlMs?: number
  onAudit?: (event: { action: string; actorId: string; targetId?: string; success: boolean }) => void | Promise<void>
}

/** Input for creating a role. */
export interface RoleInput {
  tenantId?: string
  code: string
  name: string
  description?: string
  system?: boolean
}

/** Input for one resource grant. */
export interface GrantInput {
  resourceKey: string
  effect?: GrantEffect
  fieldPolicy?: Record<string, FieldAccess>
}

/** Input for a scoped/time-boxed role binding. */
export interface BindingInput {
  roleId: string
  subjectType: SubjectType
  subjectId: string
  scope: Scope
  validFrom?: Date
  validUntil?: Date
}

interface CachedDecision {
  resource: string
  policyVersion: string
  rowPredicate: Predicate
  fields: Record<string, FieldAccess>
  grantId?: string
  expiresAt: number
}


interface PersistedBinding {
  id: string
  roleId: string
  subjectType: string
  subjectId: string
  scopeType: ScopeType
  tenantId: string
  workspaceId?: string
  projectId?: string
  validFrom?: Date
  validUntil?: Date
  status: string
}

function bindingScope(binding: PersistedBinding): Scope | undefined {
  switch (binding.scopeType) {
    case 'system':
      return { type: 'system' }
    case 'platform':
      return { type: 'platform' }
    case 'tenant':
      return { type: 'tenant', tenantId: binding.tenantId }
    case 'workspace':
      return { type: 'workspace', tenantId: binding.tenantId, workspaceId: binding.workspaceId ?? '' }
    case 'project':
      return {
        type: 'project',
        tenantId: binding.tenantId,
        workspaceId: binding.workspaceId ?? '',
        projectId: binding.projectId ?? ''
      }
  }
}

function mandatoryPredicate(scope: Scope): Predicate {
  switch (scope.type) {
    case 'system':
    case 'platform':
      return { op: 'and', children: [] }
    case 'tenant':
      return { field: 'tenantId', op: 'eq', values: [scope.tenantId] }
    case 'workspace':
      return {
        op: 'and',
        children: [
          { field: 'tenantId', op: 'eq', values: [scope.tenantId] },
          { field: 'workspaceId', op: 'eq', values: [scope.workspaceId] }
        ]
      }
    case 'project':
      return {
        op: 'and',
        children: [
          { field: 'tenantId', op: 'eq', values: [scope.tenantId] },
          { field: 'workspaceId', op: 'eq', values: [scope.workspaceId] },
          { field: 'projectId', op: 'eq', values: [scope.projectId] }
        ]
      }
  }
}

function assertResourceScope(resourceScope: ScopeType, scope: Scope): void {
  const hasTenant = 'tenantId' in scope
  switch (resourceScope) {
    case 'system':
      if (scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
    case 'platform':
      if (scope.type !== 'platform' && scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
    case 'tenant':
      if (!hasTenant && scope.type !== 'platform' && scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
    case 'workspace':
      if (scope.type !== 'workspace' && scope.type !== 'project' && scope.type !== 'system') {
        throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      }
      return
    case 'project':
      if (scope.type !== 'project' && scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
  }
}

/**
 * IAM service and authorization engine. Grants target resources, bindings are
 * scoped and time-boxed. Scope defines the row predicate; grants can restrict fields. No
 * ALLOW grant means deny; explicit DENY wins.
 */
export class IamService implements AuthorizationPort {
  private readonly options: IamServiceOptions
  private readonly db: DatabaseService
  private readonly realmScopePolicy: ScopePolicy
  private readonly decisions = new Map<string, CachedDecision>()

  constructor(options: IamServiceOptions) {
    this.options = options
    this.db = options.db
    this.realmScopePolicy = defaultScopePolicy(options.realm)
  }

  /** Create a realm/tenant role. */
  async createRole(input: RoleInput): Promise<{ id: string }> {
    if (!ROLE_CODE.test(input.code)) {
      throw new ValidationError([{ field: 'code', code: 'INVALID_ROLE_CODE', message: 'invalid role code' }], CommonCodes.INVALID_ARGUMENT)
    }
    const tenantId = this.options.realm === 'admin' ? '' : input.tenantId ?? ''
    if (this.options.realm === 'portal' && !tenantId) {
      throw new ValidationError([{ field: 'tenantId', code: 'REQUIRED', message: 'tenantId is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    try {
      const role = await this.db.withEntityManager(async (em) => {
        const existing = await em.findOne(this.options.entities.role, {
          applicationId: this.options.applicationId,
          tenantId,
          code: input.code
        } as never)
        if (existing) throw new ConflictError(undefined, { field: 'code' })
        const entity = em.create(this.options.entities.role, {
          applicationId: this.options.applicationId,
          tenantId,
          code: input.code,
          name: input.name,
          description: input.description,
          system: input.system ?? false,
          status: 'ACTIVE'
        } as never)
        em.persist(entity)
        await em.flush()
        return entity
      })
      this.invalidate()
      return { id: role.roleId }
    } catch (error) {
      if (error instanceof ConflictError) throw error
      if (/unique|duplicate/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'code' })
      throw error
    }
  }

  /** List roles, optionally filtered by tenant, name/code input and status. */
  async listRoles(
    tenantId?: string,
    filter: { input?: string; status?: string } = {}
  ): Promise<Array<{ id: string; code: string; name: string; description?: string; tenantId: string; status: string; system: boolean }>> {
    const rows = await this.db.withEntityManager((em) =>
      em.find(
        this.options.entities.role,
        {
          applicationId: this.options.applicationId,
          ...(tenantId && this.options.realm === 'portal' ? { tenantId } : {})
        } as never,
        { orderBy: { code: 'asc' } as never }
      )
    )
    const input = filter.input?.trim().toLowerCase()
    const status = filter.status?.trim()
    return rows
      .filter((role) => {
        if (status && role.status !== status) return false
        if (!input) return true
        return role.code.toLowerCase().includes(input) || role.name.toLowerCase().includes(input)
      })
      .map((role) => ({
        id: role.roleId,
        code: role.code,
        name: role.name,
        ...(role.description !== undefined ? { description: role.description } : {}),
        tenantId: role.tenantId,
        status: role.status,
        system: role.system
      }))
  }

  /** Read one role within the current realm/tenant boundary. */
  async getRole(
    roleId: string,
    tenantId?: string
  ): Promise<{ id: string; code: string; name: string; description?: string; tenantId: string; status: string; system: boolean }> {
    const role = await this.db.withEntityManager((em) =>
      em.findOne(
        this.options.entities.role,
        {
          roleId,
          applicationId: this.options.applicationId,
          ...this.tenantRoleFilter(tenantId)
        } as never
      )
    )
    if (!role) throw new NotFoundError()
    return {
      id: role.roleId,
      code: role.code,
      name: role.name,
      ...(role.description !== undefined ? { description: role.description } : {}),
      tenantId: role.tenantId,
      status: role.status,
      system: role.system
    }
  }

  /** Update role metadata/status and invalidate cached decisions. */
  async updateRole(roleId: string, input: { name?: string; description?: string; status?: 'ACTIVE' | 'DISABLED' }, tenantId?: string): Promise<void> {
    if (input.status !== undefined && input.status !== 'ACTIVE' && input.status !== 'DISABLED') {
      throw new ValidationError([{ field: 'status', code: 'INVALID', message: 'invalid role status' }], CommonCodes.INVALID_ARGUMENT)
    }
    await this.db.withEntityManager(async (em) => {
      const role = await em.findOne(this.options.entities.role, { roleId: roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!role) throw new NotFoundError()
      if (role.system && input.status === 'DISABLED') {
        throw new ConflictError(undefined, { reason: 'system role cannot be disabled' })
      }
      if (input.name !== undefined) role.name = input.name
      if (input.description !== undefined) role.description = input.description
      if (input.status !== undefined) role.status = input.status
      await em.flush()
    })
    this.invalidate()
  }

  /** Delete a non-system role with no bindings. */
  async deleteRole(roleId: string, tenantId?: string): Promise<void> {
    await this.db.withEntityManager(async (em) => {
      const role = await em.findOne(this.options.entities.role, { roleId: roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!role) throw new NotFoundError()
      if (role.system) throw new ConflictError(undefined, { reason: 'system role cannot be deleted' })
      const bindings = await em.count(this.options.entities.roleBinding, { roleId } as never)
      if (bindings > 0) throw new ConflictError(ConsoleCodes.ROLE_IN_USE)
      await em.nativeDelete(this.options.entities.roleBinding, { roleId } as never)
      await em.nativeDelete(this.options.entities.grant, {
        roleId,
        applicationId: this.options.applicationId,
        realm: this.options.realm
      })
      em.remove(role)
      await em.flush()
    })
    this.invalidate()
  }

  /** Replace role grants; duplicates and unknown resources fail. */
  async setGrants(roleId: string, grants: ReadonlyArray<GrantInput>, tenantId?: string, options: { simpleOnly?: boolean; delegableResources?: ReadonlySet<string> } = {}): Promise<void> {
    if (!Array.isArray(grants)) {
      throw new ValidationError([{ field: 'grants', code: 'INVALID', message: 'grants must be an array' }], CommonCodes.INVALID_ARGUMENT)
    }
    await this.db.transaction(this.systemContext(), async (em) => {
      const role = await em.findOne(this.options.entities.role, { roleId: roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!role) throw new NotFoundError()
      if (role.system && this.options.realm === 'portal') {
        throw new ConflictError(undefined, { reason: 'system role grants cannot be replaced' })
      }
      if (options.simpleOnly || options.delegableResources) {
        const current = await em.find(this.options.entities.grant, {
          roleId,
          applicationId: this.options.applicationId,
          realm: this.options.realm
        } as never)
        if (options.simpleOnly && current.some((grant) => grant.effect !== 'ALLOW' || grant.fieldPolicy != null || grant.fieldPolicyId != null)) {
          throw new ConflictError(undefined, { reason: 'advanced grants cannot be replaced with resource keys' })
        }
        if (options.delegableResources && current.some((grant) => grant.fieldPolicyId != null)) {
          throw new ConflictError(undefined, { reason: 'linked field policies cannot be replaced by this API' })
        }
        const retainedDenials = new Set(grants.filter((grant) => grant.effect === 'DENY').map((grant) => this.canonicalResource(grant.resourceKey)))
        if (options.delegableResources && current.some((grant) => grant.effect === 'DENY' && !retainedDenials.has(this.canonicalResource(grant.resourceKey)) && !options.delegableResources!.has(this.canonicalResource(grant.resourceKey)))) {
          throw new AuthorizationError(undefined, { reason: 'cannot remove a denial for an unheld resource' })
        }
      }
      await em.nativeDelete(this.options.entities.grant, {
        roleId,
        applicationId: this.options.applicationId,
        realm: this.options.realm
      })
      const seen = new Set<string>()
      for (const grant of grants) {
        const resourceKey = this.canonicalResource(grant.resourceKey)
        if (seen.has(resourceKey)) throw new ConflictError(undefined, { field: 'resourceKey' })
        seen.add(resourceKey)
        if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/.test(grant.resourceKey)) {
          throw new ValidationError([{ field: 'resourceKey', code: 'INVALID', message: 'invalid resource key' }], CommonCodes.INVALID_ARGUMENT)
        }
        if (grant.effect !== undefined && grant.effect !== 'ALLOW' && grant.effect !== 'DENY') {
          throw new ValidationError([{ field: 'effect', code: 'INVALID', message: 'effect must be ALLOW or DENY' }], CommonCodes.INVALID_ARGUMENT)
        }
        if (grant.fieldPolicy === null || invalidFieldPolicy(grant.fieldPolicy)) {
          throw new ValidationError([{ field: 'fieldPolicy', code: 'INVALID', message: 'field access must be omit, mask or read' }], CommonCodes.INVALID_ARGUMENT)
        }
        if (!this.options.resources.has(resourceKey)) {
          throw new ValidationError(
            [{ field: 'resourceKey', code: 'UNKNOWN_RESOURCE', message: `unknown resource ${grant.resourceKey}` }],
            CommonCodes.INVALID_ARGUMENT
          )
        }
        const entity = em.create(this.options.entities.grant, {
          applicationId: this.options.applicationId,
          realm: this.options.realm,
          roleId,
          resourceKey,
          effect: grant.effect ?? 'ALLOW',
          fieldPolicy: grant.fieldPolicy
        } as never)
        em.persist(entity)
      }
      await em.flush()
    })
    this.invalidate()
  }

  /** List grants for a role. */
  async listGrants(roleId: string, tenantId?: string): Promise<Array<{ id: string; resourceKey: string; effect: GrantEffect; fieldPolicy?: Record<string, FieldAccess>; fieldPolicyId?: string }>> {
    const rows = await this.db.withEntityManager(async (em) => {
      const role = await em.findOne(this.options.entities.role, { roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!role) throw new NotFoundError()
      return em.find(this.options.entities.grant, {
        roleId,
        applicationId: this.options.applicationId,
        realm: this.options.realm
      }, {
        orderBy: { resourceKey: 'asc' } as never
      })
    })
    return rows.map((row) => ({
      id: row.grantId,
      resourceKey: this.canonicalResource(row.resourceKey),
      effect: row.effect,
      ...(row.fieldPolicy != null ? { fieldPolicy: row.fieldPolicy } : {}),
      ...(row.fieldPolicyId != null ? { fieldPolicyId: row.fieldPolicyId } : {}),
    }))
  }

  /** Bind a role to a subject with a scope and optional validity window. */
  async createBinding(input: BindingInput, tenantId?: string, actor?: RequestContext): Promise<{ id: string }> {
    const scope = parseScope(input.scope)
    if (actor && !scopeContains(actor.scope, scope)) {
      throw new AuthorizationError(AuthCodes.FORBIDDEN)
    }
    if (!['user', 'membership', 'service'].includes(input.subjectType)) {
      throw new ValidationError([{ field: 'subjectType', code: 'INVALID', message: 'invalid subject type' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (!input.subjectId) throw new ValidationError([{ field: 'subjectId', code: 'REQUIRED', message: 'subjectId is required' }], CommonCodes.INVALID_ARGUMENT)
    const role = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.role, { roleId: input.roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
    )
    if (!role || role.status !== 'ACTIVE') throw new NotFoundError()
    const validFrom = input.validFrom ? new Date(input.validFrom) : undefined
    const validUntil = input.validUntil ? new Date(input.validUntil) : undefined
    if (validFrom && Number.isNaN(validFrom.getTime())) {
      throw new ValidationError([{ field: 'validFrom', code: 'INVALID', message: 'invalid validFrom' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (validUntil && Number.isNaN(validUntil.getTime())) {
      throw new ValidationError([{ field: 'validUntil', code: 'INVALID', message: 'invalid validUntil' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (validUntil && validFrom && validUntil <= validFrom) {
      throw new ValidationError([{ field: 'validUntil', code: 'INVALID', message: 'validUntil must be after validFrom' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (this.options.realm === 'portal' && tenantId) {
      if (!('tenantId' in scope) || scope.tenantId !== tenantId) throw new AuthorizationError(AuthCodes.FORBIDDEN)
    }
    if ('tenantId' in scope && role.tenantId && role.tenantId !== scope.tenantId) {
      throw new AuthorizationError(AuthCodes.FORBIDDEN)
    }
    const binding = await this.db.transaction(this.systemContext(), async (em) => {
      if (actor) {
        const grants = await em.find(this.options.entities.grant, {
          applicationId: this.options.applicationId,
          realm: this.options.realm,
          roleId: role.roleId,
          effect: 'ALLOW'
        })
        await assertCanDelegate(this, { ...actor, scope }, [
          'iam.binding:create',
          ...grants.map(({ resourceKey, fieldPolicy }) => ({ resourceKey, ...(fieldPolicy != null ? { fieldPolicy } : {}) }))
        ])
      }

      const existing = await em.findOne(this.options.entities.roleBinding, {
        applicationId: this.options.applicationId,
        roleId: input.roleId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        scopeType: scope.type,
        tenantId: 'tenantId' in scope ? scope.tenantId : '',
        workspaceId: 'workspaceId' in scope ? scope.workspaceId : null,
        projectId: 'projectId' in scope ? scope.projectId : null,
        status: 'ACTIVE'
      } as never)
      if (existing) {
        existing.validFrom = validFrom
        existing.validUntil = validUntil
        await em.flush()
        return existing
      }
      const entity = em.create(this.options.entities.roleBinding, {
        applicationId: this.options.applicationId,
        roleId: input.roleId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        scopeType: scope.type,
        tenantId: 'tenantId' in scope ? scope.tenantId : '',
        workspaceId: 'workspaceId' in scope ? scope.workspaceId : undefined,
        projectId: 'projectId' in scope ? scope.projectId : undefined,
        validFrom,
        validUntil,
        status: 'ACTIVE'
      } as never)
      em.persist(entity)
      await em.flush()
      return entity
    })
    this.invalidate()
    return { id: binding.roleBindingId }
  }

  /** Revoke a role binding. */
  async revokeBinding(bindingId: string, tenantId?: string): Promise<void> {
    await this.db.withEntityManager(async (em) => {
      const binding = await em.findOne(this.options.entities.roleBinding, { roleBindingId: bindingId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!binding) throw new NotFoundError()
      binding.status = 'REVOKED'
      await em.flush()
    })
    this.invalidate()
  }

  /** List bindings, optionally filtered by role. */
  async listBindings(roleId?: string, tenantId?: string): Promise<Array<{ id: string; roleId: string; subjectType: string; subjectId: string; scopeType: string; status: string }>> {
    const rows = await this.db.withEntityManager((em) =>
      em.find(
        this.options.entities.roleBinding,
        { applicationId: this.options.applicationId, ...(roleId ? { roleId } : {}), ...this.tenantRoleFilter(tenantId) } as never,
        { orderBy: { createdAt: 'desc' } as never }
      )
    )
    return rows.map((row) => ({
      id: row.roleBindingId,
      roleId: row.roleId,
      subjectType: row.subjectType,
      subjectId: row.subjectId,
      scopeType: row.scopeType,
      status: row.status
    }))
  }

  /** Resource codes visible to the principal in a scope (used by navigation). */
  async effectiveResourceCodes(principal: Principal, scope: Scope): Promise<Set<string>> {
    if (!this.allowsScope(principal, scope)) return new Set()
    const { roleIds } = await this.activeRoles(principal, scope)
    if (roleIds.length === 0) return new Set()
    const grants = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.grant, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        roleId: { $in: roleIds }
      } as never)
    )
    const allowed = new Set<string>()
    const denied = new Set<string>()
    for (const grant of grants) {
      const code = this.canonicalResource(grant.resourceKey)
      if (grant.effect === 'DENY' || grant.fieldPolicyId != null || invalidFieldPolicy(grant.fieldPolicy)) denied.add(code)
      else if (this.options.resources.has(code)) allowed.add(code)
    }
    for (const code of denied) allowed.delete(code)
    for (const [legacy, code] of this.options.resourceAliases ?? []) {
      if (allowed.has(code)) allowed.add(legacy)
    }
    return allowed
  }

  /**
   * Resolve the authoritative authorization context. Order: verified scope ->
   * active resource -> active subject binding -> ALLOW grant.
   */
  async authorize(request: AuthorizationRequest): Promise<AuthorizationContext> {
    const context = request.context
    if (context.principal.kind === 'anonymous') throw new AuthorizationError()
    if (!this.allowsScope(context.principal, context.scope)) throw new ScopeError(ScopeCodes.ACCESS_DENIED)
    assertResourceScope(request.requiredScope, context.scope)
    const key = JSON.stringify([
      context.principal.kind, context.principal.id, scopeKey(context.scope), request.resource, context.applicationId
    ])
    const cached = this.decisions.get(key)
    if (cached && cached.expiresAt > Date.now() && cached.resource === request.resource) {
      return issueAuthorizationContext({
        context,
        resource: cached.resource,
        policyVersion: cached.policyVersion,
        rowPredicate: cached.rowPredicate,
        fields: cached.fields,
        grantId: cached.grantId,
      })
    }

    const resource = this.canonicalResource(request.resource)
    if (!this.options.resources.has(resource)) throw new AuthorizationError(AuthCodes.FORBIDDEN)
    const resourceKeys = [resource]
    for (const [legacy, canonical] of this.options.resourceAliases ?? []) {
      if (canonical === resource) resourceKeys.push(legacy)
    }

    const { roleIds, nextChangeAt } = await this.activeRoles(context.principal, context.scope)
    if (roleIds.length === 0) throw new AuthorizationError(AuthCodes.FORBIDDEN)

    const grants = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.grant, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        roleId: { $in: roleIds },
        resourceKey: { $in: resourceKeys },
        effect: 'ALLOW'
      } as never)
    )
    const deny = await this.db.withEntityManager((em) =>
      em.count(this.options.entities.grant, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        roleId: { $in: roleIds },
        resourceKey: { $in: resourceKeys },
        effect: 'DENY'
      } as never)
    )
    if (deny > 0 || grants.length === 0 || grants.some((grant) => grant.fieldPolicyId != null || invalidFieldPolicy(grant.fieldPolicy))) throw new AuthorizationError(AuthCodes.FORBIDDEN)

    const grantPolicy = grants.map((grant) => grant.fieldPolicy).filter((fields): fields is Record<string, FieldAccess> => !!fields)
    const fields = intersectFieldPolicies(...grantPolicy)
    const decision: CachedDecision = {
      resource: request.resource,
      policyVersion: '1',
      rowPredicate: mandatoryPredicate(context.scope),
      fields,
      grantId: grants[0]?.grantId,
      expiresAt: Math.min(Date.now() + (this.options.cacheTtlMs ?? 0), nextChangeAt)
    }
    if ((this.options.cacheTtlMs ?? 0) > 0) this.decisions.set(key, decision)
    return issueAuthorizationContext({
      context,
      resource: decision.resource,
      policyVersion: decision.policyVersion,
      rowPredicate: decision.rowPredicate,
      fields,
      grantId: decision.grantId,
    })
  }

  invalidate(): void {
    this.decisions.clear()
  }


  private canonicalResource(code: string): string {
    return this.options.resourceAliases?.get(code) ?? code
  }

  private tenantRoleFilter(tenantId?: string): Record<string, string> {
    return this.options.realm === 'portal' && tenantId ? { tenantId } : {}
  }

  private allowsScope(principal: Principal, scope: Scope): boolean {
    return this.realmScopePolicy.allows(principal, scope) && (this.options.scopePolicy?.allows(principal, scope) ?? true)
  }

  private async activeRoles(principal: Principal, scope: Scope): Promise<{ roleIds: string[]; nextChangeAt: number }> {
    let nextChangeAt = Infinity
    if (principal.kind === 'anonymous') return { roleIds: [], nextChangeAt }
    let membershipId: string | undefined
    if ('tenantId' in scope && this.options.membership && principal.kind === 'user') {
      const membership = await this.options.membership.findActive(principal.id, scope.tenantId)
      if (!membership) return { roleIds: [], nextChangeAt }
      membershipId = membership.id
    }
    const subjects = principal.kind === 'user'
      ? [
          { subjectType: 'user', subjectId: principal.id },
          ...(membershipId ? [{ subjectType: 'membership', subjectId: membershipId }] : [])
        ]
      : [{ subjectType: 'service', subjectId: principal.id }]
    const now = new Date()
    const bindings = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.roleBinding, {
        applicationId: this.options.applicationId,
        status: 'ACTIVE',
        $or: subjects
      } as never)
    )
    const roleIds = new Set<string>()
    for (const binding of bindings) {
      const target = bindingScope(binding as unknown as PersistedBinding)
      if (!target || !scopeContains(target, scope)) continue
      if (binding.validUntil && binding.validUntil <= now) continue
      // A future binding may introduce a DENY grant, so its start also ends the cached decision.
      if (binding.validFrom && binding.validFrom > now) {
        nextChangeAt = Math.min(nextChangeAt, binding.validFrom.getTime())
        continue
      }
      if (binding.validUntil) nextChangeAt = Math.min(nextChangeAt, binding.validUntil.getTime())
      roleIds.add(binding.roleId)
    }
    if (roleIds.size === 0) return { roleIds: [], nextChangeAt }
    const roles = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.role, {
        applicationId: this.options.applicationId,
        status: 'ACTIVE',
        roleId: { $in: [...roleIds] }
      })
    )
    return { roleIds: roles.map(({ roleId }) => roleId), nextChangeAt }
  }

  private systemContext() {
    return {
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      requestId: randomUUID(),
      traceId: randomUUID(),
      executionId: randomUUID(),
      principal: { id: 'system', kind: 'system' as const },
      actor: { id: 'system', kind: 'system' as const },
      scope: { type: 'system' as const },
      locale: 'en-US',
      timezone: 'UTC'
    }
  }
}

/** Re-export for adapters that need the grant entity type. */
export type { PermissionGrantEntity }
