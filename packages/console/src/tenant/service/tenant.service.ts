/**
 * Tenant lifecycle.
 *
 * Create tenant + owner membership in one transaction, disable without deleting
 * data, transfer ownership, manage members and invitations. IAM owner setup is a
 * required transactional initializer.
 */
import { randomUUID } from 'node:crypto'
import {
  AuthorizationError,
  CommonCodes,
  ConflictError,
  NotFoundError,
  ValidationError,
  type ExecutionContext
} from '@comlino/base'
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
import type { FilterQuery } from '@mikro-orm/core'
import { ConsoleCodes } from '../../contracts.js'
import { InvitationEntity, MembershipEntity, TenantRecord } from '../domain/entity/index.js'
import { WorkspaceMemberEntity } from '../../workspace/domain/entity/workspace-member.entity.js'
import type { TenantType } from '../domain/types/index.js'

/** Context available to an initializer inside the tenant transaction. */
export interface TenantInitializationContext {
  /** Use database.boundaryRepository() to obtain a repository; never an EntityManager. */
  db: DatabaseService
}

/** Domain hook invoked inside the tenant transaction (IAM owner role/binding). */
export interface TenantInitializer {
  /** Required initializers run in the tenant transaction and must not call remote systems. */
  required(context: TenantInitializationContext, input: { tenantId: string; ownerUserId: string; applicationId: string }): Promise<void>
  /** Optional initializers run after commit, idempotently. */
  optional?(input: { tenantId: string; ownerUserId: string; applicationId: string }): Promise<void>
  /**
   * Bind a membership that just joined an existing tenant, in the same
   * transaction as the membership itself.
   *
   * Without a binding the newcomer is an active member with no role, so every
   * resource check fails and the application looks broken to them. `roleTemplateRef`
   * comes from the invitation and is a role code inside this tenant only.
   */
  memberJoined?(context: TenantInitializationContext, input: {
    tenantId: string
    membershipId: string
    userId: string
    roleTemplateRef?: string
  }): Promise<void>
  /** Move the generated owner role binding inside the transfer transaction. */
  transferOwner?(context: TenantInitializationContext, input: {
    tenantId: string
    oldOwnerMembershipId?: string
    newOwnerMembershipId: string
  }): Promise<void>
}

/** Dependencies and hooks for tenant lifecycle. */
export interface TenantServiceOptions {
  applicationId: string
  db: DatabaseService
  initializer?: TenantInitializer
  onDisabled?: (tenantId: string) => Promise<void> | void
  onAuthorizationChanged?: () => Promise<void> | void
  onAudit?: (event: { action: string; tenantId?: string; actorId?: string; success: boolean; code: string }) => void | Promise<void>
}

/** Safe tenant view. */
export interface TenantView {
  id: string
  name: string
  code: string
  type: TenantType
  status: string
  ownerMembershipId?: string
  createdAt: Date
}

/**
 * Tenant lifecycle. Creation writes tenant + owner membership and invokes the
 * required IAM initializer in one transaction. Disable revokes effective
 * contexts but never deletes data.
 */
export class TenantService {
  private readonly tenants: BoundaryRepository<TenantRecord>
  private readonly membershipRows: BoundaryRepository<MembershipEntity>
  private readonly invitations: BoundaryRepository<InvitationEntity>
  private readonly workspaceMembers: BoundaryRepository<WorkspaceMemberEntity>

  constructor(
    private readonly options: TenantServiceOptions
  ) {
    this.tenants = options.db.boundaryRepository(TenantRecord, { applicationId: options.applicationId })
    this.membershipRows = options.db.boundaryRepository(MembershipEntity, {})
    this.invitations = options.db.boundaryRepository(InvitationEntity, {})
    this.workspaceMembers = options.db.boundaryRepository(WorkspaceMemberEntity, {})
  }

  /** Create a tenant and owner membership in one transaction. */
  async create(input: {
    name: string
    code: string
    type?: TenantType
    ownerUserId: string
    attributes?: Record<string, unknown>
    actorId?: string
  }): Promise<TenantView> {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(input.code)) {
      throw new ValidationError([{ field: 'code', code: 'INVALID', message: 'invalid tenant code' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (!input.name?.trim()) {
      throw new ValidationError([{ field: 'name', code: 'REQUIRED', message: 'name is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (input.type && !['PERSONAL', 'TEAM', 'ORGANIZATION', 'ENTERPRISE', 'OTHER'].includes(input.type)) {
      throw new ValidationError([{ field: 'type', code: 'INVALID', message: 'invalid tenant type' }], CommonCodes.INVALID_ARGUMENT)
    }
    try {
      const tenant = await this.options.db.transaction(this.systemContext(), async () => {
        const existing = await this.tenants.findOne({ code: input.code })
        if (existing) throw new ConflictError(undefined, { field: 'code' })
        const record = await this.tenants.create({
          name: input.name.trim(),
          code: input.code,
          type: input.type ?? 'TEAM',
          status: 'ACTIVE',
          attributesJson: input.attributes,
          createdBy: input.actorId ?? input.ownerUserId,
          updatedBy: input.actorId ?? input.ownerUserId
        })
        const membership = await this.membershipRows.create({
          tenantId: record.tenantId,
          userId: input.ownerUserId,
          status: 'ACTIVE',
          joinedAt: new Date()
        })
        await this.tenants.nativeUpdate(
          { tenantId: record.tenantId },
          { ownerMembershipId: membership.membershipId }
        )
        record.ownerMembershipId = membership.membershipId
        if (this.options.initializer) {
          await this.options.initializer.required({ db: this.options.db }, {
            tenantId: record.tenantId,
            ownerUserId: input.ownerUserId,
            applicationId: this.options.applicationId
          })
        }
        return record
      })
      if (this.options.initializer?.optional) {
        // Optional initializers run after commit and are idempotent.
        await this.options.initializer.optional({
          tenantId: tenant.tenantId,
          ownerUserId: input.ownerUserId,
          applicationId: this.options.applicationId
        })
      }
      await this.options.onAuthorizationChanged?.()
      await this.audit({ action: 'TENANT_CREATED', tenantId: tenant.tenantId, actorId: input.ownerUserId, success: true, code: 'OK' })
      return this.toView(tenant)
    } catch (error) {
      if (error instanceof ConflictError) throw error
      if (/unique|duplicate/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'code' })
      await this.audit({ action: 'TENANT_CREATED', actorId: input.ownerUserId, success: false, code: 'CONFLICT' })
      throw error
    }
  }

  /**
   * Idempotently provision a user for personal/single tenant modes.
   * Multi-tenant mode is a no-op; users create/join tenants explicitly.
   */
  async provisionUser(input: {
    userId: string
    displayName?: string
    mode: 'multi' | 'single' | 'personal'
    fixed?: { code?: string; name?: string; type?: TenantType }
  }): Promise<{ tenantId?: string }> {
    if (input.mode === 'multi') return {}
    if (input.mode === 'personal') {
      const code = `personal-${input.userId}`
      const existing = await this.findByCode(code)
      if (!existing) {
        try {
          const created = await this.create({
            name: input.displayName?.trim() || 'Personal',
            code,
            type: 'PERSONAL',
            ownerUserId: input.userId,
            actorId: input.userId
          })
          return { tenantId: created.id }
        } catch (error) {
          if (!(error instanceof ConflictError)) throw error
          const raced = await this.findByCode(code)
          if (!raced) throw error
          await this.ensureMembership(raced.id, input.userId)
          return { tenantId: raced.id }
        }
      }
      await this.ensureMembership(existing.id, input.userId)
      return { tenantId: existing.id }
    }
    const code = input.fixed?.code ?? 'default'
    const existing = await this.findByCode(code)
    if (!existing) {
      try {
        const created = await this.create({
          name: input.fixed?.name ?? 'Default Team',
          code,
          type: input.fixed?.type ?? 'TEAM',
          ownerUserId: input.userId,
          actorId: input.userId
        })
        return { tenantId: created.id }
      } catch (error) {
        if (!(error instanceof ConflictError)) throw error
        const raced = await this.findByCode(code)
        if (!raced) throw error
        await this.ensureMembership(raced.id, input.userId)
        return { tenantId: raced.id }
      }
    }
    await this.ensureMembership(existing.id, input.userId)
    return { tenantId: existing.id }
  }

  /** Find an active tenant by stable code. */
  async findByCode(code: string): Promise<TenantView | undefined> {
    const row = await this.tenants.findOne({ code })
    return row ? this.toView(row) : undefined
  }

  /** Ensure a tenant membership exists and is active. */
  async ensureMembership(tenantId: string, userId: string): Promise<{ membershipId: string }> {
    const result = await this.options.db.transaction(this.systemContext(), async () => {
      const tenant = await this.tenants.findOne({ tenantId })
      if (!tenant) throw new NotFoundError()
      let membership = await this.membershipRows.findOne({ tenantId, userId })
      if (!membership) {
        membership = await this.membershipRows.create({
          tenantId,
          userId,
          status: 'ACTIVE',
          joinedAt: new Date()
        })
      } else if (membership.status !== 'ACTIVE') {
        await this.clearWorkspaceMemberships(tenantId, userId)
        await this.membershipRows.nativeUpdate({ tenantId, userId }, { status: 'ACTIVE' })
      }
      // A membership without a role can sign in but can do nothing: the same
      // reason invitation acceptance binds one.
      await this.options.initializer?.memberJoined?.({ db: this.options.db }, {
        tenantId,
        membershipId: membership.membershipId,
        userId
      })
      return { membershipId: membership.membershipId }
    })
    await this.options.onAuthorizationChanged?.()
    return result
  }

  /** Read a tenant by id. */
  async get(tenantId: string): Promise<TenantView> {
    const tenant = await this.tenants.findOne({ tenantId })
    if (!tenant) throw new NotFoundError()
    return this.toView(tenant)
  }

  /** List active tenants for a user. */
  async listForUser(userId: string): Promise<TenantView[]> {
    const memberships = await this.membershipRows.find({ userId, status: 'ACTIVE' })
    if (memberships.length === 0) return []
    const ids = memberships.map((membership) => membership.tenantId)
    const rows = await this.tenants.find(
      { tenantId: { $in: ids }, status: 'ACTIVE' } as FilterQuery<TenantRecord>,
      { orderBy: { createdAt: 'asc' } }
    )
    return rows.map((row) => this.toView(row))
  }

  /** List tenants for operators. */
  async list(options: { includeDisabled?: boolean } = {}): Promise<TenantView[]> {
    const rows = await this.tenants.find(
      { ...(options.includeDisabled ? {} : { status: { $ne: 'DISABLED' } }) } as FilterQuery<TenantRecord>,
      { orderBy: { createdAt: 'desc' } }
    )
    return rows.map((row) => this.toView(row))
  }

  /** Disable a tenant without deleting data. */
  async disable(tenantId: string, actorId?: string): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async () => {
      const tenant = await this.tenants.findOne({ tenantId })
      if (!tenant) throw new NotFoundError()
      if (tenant.status === 'DISABLED') return
      await this.tenants.nativeUpdate({ tenantId }, { status: 'DISABLED', updatedBy: actorId ?? 'system' })
    })
    if (this.options.onDisabled) await this.options.onDisabled(tenantId)
    await this.options.onAuthorizationChanged?.()
    await this.audit({ action: 'TENANT_DISABLED', tenantId, actorId, success: true, code: 'OK' })
  }

  /** Transfer the tenant owner membership. */
  async transferOwner(tenantId: string, newOwnerUserId: string, actorId?: string): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async () => {
      const tenant = await this.tenants.findOne({ tenantId })
      if (!tenant) throw new NotFoundError()
      const membership = await this.membershipRows.findOne({ tenantId, userId: newOwnerUserId, status: 'ACTIVE' })
      if (!membership) throw new NotFoundError()
      const oldOwnerMembershipId = tenant.ownerMembershipId
      await this.tenants.nativeUpdate(
        { tenantId },
        { ownerMembershipId: membership.membershipId, updatedBy: actorId ?? 'system' }
      )
      await this.options.initializer?.transferOwner?.({ db: this.options.db }, {
        tenantId,
        oldOwnerMembershipId,
        newOwnerMembershipId: membership.membershipId
      })
    })
    await this.options.onAuthorizationChanged?.()
    await this.audit({ action: 'TENANT_OWNER_TRANSFERRED', tenantId, actorId, success: true, code: 'OK' })
  }

  /** List memberships for a tenant. */
  async memberships(tenantId: string): Promise<Array<{ id: string; userId: string; status: string; joinedAt: Date }>> {
    const tenant = await this.tenants.findOne({ tenantId })
    if (!tenant) throw new NotFoundError()
    const rows = await this.membershipRows.find({ tenantId }, { orderBy: { joinedAt: 'asc' } })
    return rows.map((row) => ({ id: row.membershipId, userId: row.userId, status: row.status, joinedAt: row.joinedAt }))
  }

  /** Find an active membership for authorization. */
  async findActiveMembership(userId: string, tenantId: string): Promise<{ id: string } | undefined> {
    const tenant = await this.tenants.findOne({ tenantId })
    if (!tenant) return undefined
    if (tenant.status !== 'ACTIVE') throw new AuthorizationError(ConsoleCodes.TENANT_DISABLED)
    const row = await this.membershipRows.findOne({ tenantId, userId, status: 'ACTIVE' })
    return row ? { id: row.membershipId } : undefined
  }

  /** Remove a non-owner member. */
  async removeMember(tenantId: string, userId: string, actorId?: string): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async () => {
      const tenant = await this.tenants.findOne({ tenantId })
      if (!tenant) throw new NotFoundError()
      const membership = await this.membershipRows.findOne({ tenantId, userId })
      if (!membership) throw new NotFoundError()
      if (tenant.ownerMembershipId === membership.membershipId) {
        throw new ConflictError(ConsoleCodes.LAST_OWNER, { reason: 'cannot remove the last owner' })
      }
      await this.membershipRows.nativeUpdate({ tenantId, userId }, { status: 'REMOVED' })
      await this.clearWorkspaceMemberships(tenantId, userId)
    })
    await this.options.onAuthorizationChanged?.()
    await this.audit({ action: 'MEMBER_REMOVED', tenantId, actorId, success: true, code: 'OK' })
  }

  /** Create a tenant invitation. */
  async invite(input: { tenantId: string; identity: string; invitedBy: string; ttlMs?: number; roleTemplateRef?: string }, token: string): Promise<{ id: string; expiresAt: Date }> {
    if (!input.identity?.trim()) {
      throw new ValidationError([{ field: 'identity', code: 'REQUIRED', message: 'identity is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (!token) {
      throw new ValidationError([{ field: 'token', code: 'REQUIRED', message: 'token is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    const tenant = await this.tenants.findOne({ tenantId: input.tenantId })
    if (!tenant || tenant.status !== 'ACTIVE') throw new NotFoundError()
    const expiresAt = new Date(Date.now() + (input.ttlMs ?? 7 * 24 * 60 * 60 * 1000))
    const invitation = await this.invitations.create({
      tenantId: input.tenantId,
      tokenHash: token,
      invitedIdentity: input.identity.trim().toLowerCase(),
      roleTemplateRef: input.roleTemplateRef,
      expiresAt,
      invitedBy: input.invitedBy,
      status: 'PENDING'
    })
    return { id: invitation.invitationId, expiresAt }
  }

  /** Consume an invitation and activate membership. */
  async acceptInvitation(input: { tokenHash: string; userId: string }): Promise<{ tenantId: string; membershipId: string }> {
    const result = await this.options.db.transaction(this.systemContext(), async () => {
      const invitation = await this.invitations.findOne({ tokenHash: input.tokenHash, status: 'PENDING' })
      if (!invitation) throw new NotFoundError()
      const tenant = await this.tenants.findOne({ tenantId: invitation.tenantId, status: 'ACTIVE' })
      if (!tenant) throw new NotFoundError()
      if (invitation.expiresAt.getTime() <= Date.now()) throw new ConflictError(ConsoleCodes.INVALID_INVITATION)
      let membership = await this.membershipRows.findOne({ tenantId: invitation.tenantId, userId: input.userId })
      if (!membership) {
        membership = await this.membershipRows.create({
          tenantId: invitation.tenantId,
          userId: input.userId,
          status: 'ACTIVE',
          joinedAt: new Date(),
          invitedBy: invitation.invitedBy
        })
      } else if (membership.status !== 'ACTIVE') {
        await this.clearWorkspaceMemberships(invitation.tenantId, input.userId)
        await this.membershipRows.nativeUpdate(
          { tenantId: invitation.tenantId, userId: input.userId },
          { status: 'ACTIVE' }
        )
      }
      await this.invitations.nativeUpdate(
        { invitationId: invitation.invitationId },
        { status: 'CONSUMED', consumedAt: new Date() }
      )
      // Bind the new membership before commit: a member with no role is
      // indistinguishable from a broken account.
      await this.options.initializer?.memberJoined?.({ db: this.options.db }, {
        tenantId: invitation.tenantId,
        membershipId: membership.membershipId,
        userId: input.userId,
        ...(invitation.roleTemplateRef !== undefined ? { roleTemplateRef: invitation.roleTemplateRef } : {})
      })
      return { tenantId: invitation.tenantId, membershipId: membership.membershipId }
    })
    await this.options.onAuthorizationChanged?.()
    return result
  }

  private async clearWorkspaceMemberships(tenantId: string, userId: string): Promise<void> {
    if (this.options.db.raw.getMetadata().has(WorkspaceMemberEntity)) {
      await this.workspaceMembers.nativeDelete({ tenantId, userId })
    }
  }

  private toView(row: TenantRecord): TenantView {
    return {
      id: row.tenantId,
      name: row.name,
      code: row.code,
      type: row.type,
      status: row.status,
      ownerMembershipId: row.ownerMembershipId,
      createdAt: row.createdAt
    }
  }

  private systemContext(): ExecutionContext {
    return {
      applicationId: this.options.applicationId,
      realm: 'portal',
      requestId: randomUUID(),
      traceId: randomUUID(),
      executionId: randomUUID(),
      principal: { id: 'system', kind: 'system' },
      actor: { id: 'system', kind: 'system' },
      scope: { type: 'system' },
      locale: 'en-US',
      timezone: 'UTC'
    }
  }

  private async audit(event: { action: string; tenantId?: string; actorId?: string; success: boolean; code: string }): Promise<void> {
    if (this.options.onAudit) await this.options.onAudit(event)
  }
}
