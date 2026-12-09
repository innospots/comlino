/**
 * IAM authorization engine.
 *
 * Roles, grants, scoped/time-boxed bindings and data/field policies. Implements the
 * Service AuthorizationPort with default deny and explicit DENY precedence.
 */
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
  mergePredicates,
  scopeContains,
  scopeKey,
  validatePredicate,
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
import { issueAuthorizationContext, type AuthorizationPort, type AuthorizationRequest } from '@comlino/service'
import { ResourceEntity } from '../../resource/domain/entity/resource.entity.js'
import { ConsoleCodes } from '../../contracts.js'
import type { DataPolicyEntity, GrantEffect, IamEntitySet, PermissionGrantEntity } from '../domain/entity/index.js'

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
  /** Decision cache TTL; 0 disables caching (recommended for tests). */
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
  dataPolicyId?: string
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
  dataPolicyId?: string
  expiresAt: number
}

const ROLE_CODE = /^[a-zA-Z][a-zA-Z0-9_.:-]{1,63}$/

interface PersistedBinding {
  id: string
  roleId: string
  subjectType: string
  subjectId: string
  scopeType: ScopeType
  tenantId: string
  organizationId?: string
  workspaceId?: string
  projectId?: string
  validFrom?: Date
  validUntil?: Date
  status: string
}

function bindingScope(binding: PersistedBinding): Scope {
  switch (binding.scopeType) {
    case 'system':
      return { type: 'system' }
    case 'platform':
      return { type: 'platform' }
    case 'tenant':
      return { type: 'tenant', tenantId: binding.tenantId }
    case 'organization':
      return { type: 'organization', tenantId: binding.tenantId, organizationId: binding.organizationId ?? '' }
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
    case 'organization':
      return {
        op: 'and',
        children: [
          { field: 'tenantId', op: 'eq', values: [scope.tenantId] },
          { field: 'organizationId', op: 'eq', values: [scope.organizationId] }
        ]
      }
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
      if (scope.type !== 'system' && scope.type !== 'platform') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
    case 'platform':
      if (scope.type !== 'platform' && scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
    case 'tenant':
      if (!hasTenant && scope.type !== 'platform' && scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
      return
    case 'organization':
      if (scope.type !== 'organization' && scope.type !== 'system') throw new ScopeError(ScopeCodes.ACCESS_DENIED)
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
 * scoped and time-boxed, and data policies narrow the row/field predicate. No
 * ALLOW grant means deny; explicit DENY wins.
 */
export class IamService implements AuthorizationPort {
  private readonly options: IamServiceOptions
  private readonly db: DatabaseService
  private readonly decisions = new Map<string, CachedDecision>()

  constructor(options: IamServiceOptions) {
    this.options = options
    this.db = options.db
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

  /** List roles, optionally filtered by tenant. */
  async listRoles(tenantId?: string): Promise<Array<{ id: string; code: string; name: string; tenantId: string; status: string; system: boolean }>> {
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
    return rows.map((role) => ({
      id: role.roleId,
      code: role.code,
      name: role.name,
      tenantId: role.tenantId,
      status: role.status,
      system: role.system
    }))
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
      await em.nativeDelete(this.options.entities.grant, { roleId } as never)
      em.remove(role)
      await em.flush()
    })
    this.invalidate()
  }

  /** Replace role grants; duplicates and unknown resources fail. */
  async setGrants(roleId: string, grants: ReadonlyArray<GrantInput>, tenantId?: string): Promise<void> {
    if (!Array.isArray(grants)) {
      throw new ValidationError([{ field: 'grants', code: 'INVALID', message: 'grants must be an array' }], CommonCodes.INVALID_ARGUMENT)
    }
    await this.db.transaction(this.systemContext(), async (em) => {
      const role = await em.findOne(this.options.entities.role, { roleId: roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!role) throw new NotFoundError()
      if (role.system && this.options.realm === 'portal') {
        throw new ConflictError(undefined, { reason: 'system role grants cannot be replaced' })
      }
      await em.nativeDelete(this.options.entities.grant, { roleId } as never)
      const seen = new Set<string>()
      for (const grant of grants) {
        if (seen.has(grant.resourceKey)) throw new ConflictError(undefined, { field: 'resourceKey' })
        seen.add(grant.resourceKey)
        if (!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/.test(grant.resourceKey)) {
          throw new ValidationError([{ field: 'resourceKey', code: 'INVALID', message: 'invalid resource key' }], CommonCodes.INVALID_ARGUMENT)
        }
        if (grant.effect !== undefined && grant.effect !== 'ALLOW' && grant.effect !== 'DENY') {
          throw new ValidationError([{ field: 'effect', code: 'INVALID', message: 'effect must be ALLOW or DENY' }], CommonCodes.INVALID_ARGUMENT)
        }
        if (grant.dataPolicyId) {
          const policy = await em.findOne(this.options.entities.dataPolicy, {
            dataPolicyId: grant.dataPolicyId,
            applicationId: this.options.applicationId,
            realm: this.options.realm,
            status: 'ACTIVE'
          } as never)
          if (!policy) {
            throw new ValidationError([{ field: 'dataPolicyId', code: 'UNKNOWN', message: 'unknown data policy' }], CommonCodes.INVALID_ARGUMENT)
          }
        }
        const resource = await em.findOne(ResourceEntity, {
          applicationId: this.options.applicationId,
          realm: this.options.realm,
          code: grant.resourceKey,
          status: 'ACTIVE'
        } as never)
        if (!resource) {
          throw new ValidationError(
            [{ field: 'resourceKey', code: 'UNKNOWN_RESOURCE', message: `unknown resource ${grant.resourceKey}` }],
            CommonCodes.INVALID_ARGUMENT
          )
        }
        const entity = em.create(this.options.entities.grant, {
          applicationId: this.options.applicationId,
          realm: this.options.realm,
          roleId,
          resourceKey: grant.resourceKey,
          effect: grant.effect ?? 'ALLOW',
          dataPolicyId: grant.dataPolicyId,
          fieldPolicy: grant.fieldPolicy
        } as never)
        em.persist(entity)
      }
      await em.flush()
    })
    this.invalidate()
  }

  /** List grants for a role. */
  async listGrants(roleId: string, tenantId?: string): Promise<Array<{ id: string; resourceKey: string; effect: GrantEffect; dataPolicyId?: string }>> {
    const rows = await this.db.withEntityManager(async (em) => {
      const role = await em.findOne(this.options.entities.role, { roleId, applicationId: this.options.applicationId, ...this.tenantRoleFilter(tenantId) } as never)
      if (!role) throw new NotFoundError()
      return em.find(this.options.entities.grant, { roleId, applicationId: this.options.applicationId } as never, {
        orderBy: { resourceKey: 'asc' } as never
      })
    })
    return rows.map((row) => ({
      id: row.grantId,
      resourceKey: row.resourceKey,
      effect: row.effect,
      dataPolicyId: row.dataPolicyId ?? undefined
    }))
  }

  /** Bind a role to a subject with a scope and optional validity window. */
  async createBinding(input: BindingInput, tenantId?: string): Promise<{ id: string }> {
    const scope = parseScope((input as { scope: unknown }).scope)
    if (!['user', 'membership', 'organization', 'service'].includes(input.subjectType)) {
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
    const binding = await this.db.withEntityManager(async (em) => {
      const existing = await em.findOne(this.options.entities.roleBinding, {
        applicationId: this.options.applicationId,
        roleId: input.roleId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        scopeType: scope.type,
        tenantId: 'tenantId' in scope ? scope.tenantId : '',
        organizationId: 'organizationId' in scope ? scope.organizationId : null,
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
        organizationId: 'organizationId' in scope ? scope.organizationId : undefined,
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

  /** Create a row/field data policy. */
  async createDataPolicy(input: {
    resourceKey: string
    tenantId?: string
    kind?: DataPolicyEntity['kind']
    expression?: Predicate
    fields?: Record<string, FieldAccess>
  }): Promise<{ id: string }> {
    const expression = input.expression ? validatePredicate(input.expression) : undefined
    const policy = await this.db.withEntityManager(async (em) => {
      const entity = em.create(this.options.entities.dataPolicy, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        tenantId: input.tenantId ?? '',
        resourceKey: input.resourceKey,
        kind: input.kind ?? 'CUSTOM',
        expressionJson: expression,
        fieldPolicyJson: input.fields,
        version: 1,
        status: 'ACTIVE'
      } as never)
      em.persist(entity)
      await em.flush()
      return entity
    })
    this.invalidate()
    return { id: policy.dataPolicyId }
  }

  /** Resource codes visible to the principal in a scope (used by navigation). */
  async effectiveResourceCodes(principal: Principal, scope: Scope): Promise<Set<string>> {
    const roleIds = await this.activeRoleIds(principal, scope)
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
      if (grant.effect === 'DENY') denied.add(grant.resourceKey)
      else allowed.add(grant.resourceKey)
    }
    for (const code of denied) allowed.delete(code)
    if (allowed.size === 0) return allowed
    const active = await this.db.withEntityManager((em) =>
      em.find(ResourceEntity, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        status: 'ACTIVE',
        code: { $in: [...allowed] }
      } as never)
    )
    return new Set(active.map((resource) => resource.code))
  }

  /**
   * Resolve the authoritative authorization context. Order: verified scope ->
   * active resource -> active subject binding -> ALLOW grant -> data policy.
   */
  async authorize(request: AuthorizationRequest): Promise<AuthorizationContext> {
    const context = request.context
    if (context.principal.kind === 'anonymous') throw new AuthorizationError()
    assertResourceScope(request.requiredScope, context.scope)
    const key = `${context.principal.id}:${scopeKey(context.scope)}:${request.resource}:${context.applicationId}`
    const cached = this.decisions.get(key)
    if (cached && cached.expiresAt > Date.now() && cached.resource === request.resource) {
      return issueAuthorizationContext({
        context,
        resource: cached.resource,
        policyVersion: cached.policyVersion,
        rowPredicate: cached.rowPredicate,
        fields: cached.fields,
        grantId: cached.grantId,
        dataPolicyId: cached.dataPolicyId
      })
    }

    const resource = await this.db.withEntityManager((em) =>
      em.findOne(ResourceEntity, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        code: request.resource,
        status: 'ACTIVE'
      } as never)
    )
    if (!resource) throw new AuthorizationError(AuthCodes.FORBIDDEN)

    const roleIds = await this.activeRoleIds(context.principal, context.scope)
    if (roleIds.length === 0) throw new AuthorizationError(AuthCodes.FORBIDDEN)

    const grants = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.grant, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        roleId: { $in: roleIds },
        resourceKey: request.resource,
        effect: 'ALLOW'
      } as never)
    )
    const deny = await this.db.withEntityManager((em) =>
      em.count(this.options.entities.grant, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        roleId: { $in: roleIds },
        resourceKey: request.resource,
        effect: 'DENY'
      } as never)
    )
    if (deny > 0 || grants.length === 0) throw new AuthorizationError(AuthCodes.FORBIDDEN)

    const policyIds = grants.map((grant) => grant.dataPolicyId).filter((id): id is string => !!id)
    const policies = policyIds.length
      ? await this.db.withEntityManager((em) =>
          em.find(this.options.entities.dataPolicy, {
            dataPolicyId: { $in: policyIds },
            applicationId: this.options.applicationId,
            realm: this.options.realm,
            ...('tenantId' in context.scope
              ? { tenantId: { $in: ['', context.scope.tenantId] } }
              : {}),
            status: 'ACTIVE'
          } as never)
        )
      : []
    if (policyIds.length !== policies.length) throw new AuthorizationError(AuthCodes.FORBIDDEN)
    const predicates: Predicate[] = [mandatoryPredicate(context.scope)]
    const fieldPolicies: Array<Record<string, FieldAccess>> = []
    let maxVersion = 1
    for (const policy of policies) {
      if (policy.expressionJson) predicates.push(validatePredicate(policy.expressionJson))
      else predicates.push(this.policyKindPredicate(policy, context))
      if (policy.fieldPolicyJson) fieldPolicies.push(policy.fieldPolicyJson)
      maxVersion = Math.max(maxVersion, policy.version)
    }
    const grantPolicy = grants.map((grant) => grant.fieldPolicy).filter((fields): fields is Record<string, FieldAccess> => !!fields)
    const fields = intersectFieldPolicies(...fieldPolicies, ...grantPolicy)
    const rowPredicate = mergePredicates(...predicates)
    const decision: CachedDecision = {
      resource: request.resource,
      policyVersion: `${resource.revision}:${maxVersion}`,
      rowPredicate,
      fields,
      grantId: grants[0]?.grantId,
      dataPolicyId: grants[0]?.dataPolicyId,
      expiresAt: Date.now() + (this.options.cacheTtlMs ?? 0)
    }
    if ((this.options.cacheTtlMs ?? 0) > 0) this.decisions.set(key, decision)
    return issueAuthorizationContext({
      context,
      resource: decision.resource,
      policyVersion: decision.policyVersion,
      rowPredicate,
      fields,
      grantId: decision.grantId,
      dataPolicyId: decision.dataPolicyId
    })
  }

  invalidate(): void {
    this.decisions.clear()
  }

  /**
   * Default row predicates for standard data-scope kinds. CUSTOM policies must
   * provide a structured expression; the mandatory tenant boundary is always
   * merged outside this method.
   */
  private policyKindPredicate(policy: DataPolicyEntity, context: RequestContext): Predicate {
    switch (policy.kind) {
      case 'SELF':
        return { field: 'ownerId', op: 'eq', values: [context.principal.id] }
      case 'TENANT':
        return 'tenantId' in context.scope
          ? { field: 'tenantId', op: 'eq', values: [context.scope.tenantId] }
          : { op: 'and', children: [] }
      case 'ORGANIZATION':
        return context.scope.type === 'organization'
          ? { field: 'organizationId', op: 'eq', values: [context.scope.organizationId] }
          : { op: 'and', children: [] }
      case 'WORKSPACE':
        return context.scope.type === 'workspace' || context.scope.type === 'project'
          ? { field: 'workspaceId', op: 'eq', values: [context.scope.workspaceId] }
          : { op: 'and', children: [] }
      case 'PROJECT':
        return context.scope.type === 'project'
          ? { field: 'projectId', op: 'eq', values: [context.scope.projectId] }
          : { op: 'and', children: [] }
      case 'ORGANIZATION_TREE':
        // Organization-tree expansion is an explicit repository/policy adapter;
        // the default predicate remains the organization boundary.
        return context.scope.type === 'organization'
          ? { field: 'organizationId', op: 'eq', values: [context.scope.organizationId] }
          : { op: 'and', children: [] }
      case 'OPERATIONS':
      case 'CUSTOM':
        return { op: 'and', children: [] }
    }
  }

  private tenantRoleFilter(tenantId?: string): Record<string, string> {
    return this.options.realm === 'portal' && tenantId ? { tenantId } : {}
  }

  private async activeRoleIds(principal: Principal, scope: Scope): Promise<string[]> {
    let membershipId: string | undefined
    if ('tenantId' in scope && this.options.membership && principal.kind === 'user') {
      const membership = await this.options.membership.findActive(principal.id, scope.tenantId)
      if (!membership) return []
      membershipId = membership.id
    }
    const entities = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.roleBinding, {
        applicationId: this.options.applicationId,
        status: 'ACTIVE'
      } as never)
    )
    const now = new Date()
    const subjectIds = new Set<string>([principal.id])
    if (membershipId) subjectIds.add(membershipId)
    if (principal.kind === 'service' || principal.kind === 'system') subjectIds.add(principal.id)
    const roles = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.role, {
        applicationId: this.options.applicationId,
        status: 'ACTIVE'
      } as never)
    )
    const activeRoleIds = new Set(roles.map((role) => role.roleId))
    return entities
      .filter((binding) => activeRoleIds.has(binding.roleId))
      .filter((binding) => {
        const subjectMatch =
          (binding.subjectType === 'user' && principal.kind === 'user' && subjectIds.has(binding.subjectId)) ||
          (binding.subjectType === 'membership' && !!membershipId && binding.subjectId === membershipId) ||
          (binding.subjectType === 'service' && (principal.kind === 'service' || principal.kind === 'system') && binding.subjectId === principal.id) ||
          (binding.subjectType === 'organization' && scope.type === 'organization' && binding.subjectId === scope.organizationId)
        if (!subjectMatch) return false
        if (binding.validFrom && binding.validFrom > now) return false
        if (binding.validUntil && binding.validUntil <= now) return false
        const target = bindingScope(binding as unknown as PersistedBinding)
        return scopeContains(target, scope)
      })
      .map((binding) => binding.roleId)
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
