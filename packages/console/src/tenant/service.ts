/**
 * Tenant lifecycle.
 *
 * Create tenant + owner membership in one transaction, disable without deleting
 * data, transfer ownership, manage members and invitations. IAM owner setup is a
 * required transactional initializer.
 */
import { randomUUID } from 'node:crypto'
import {
  CommonCodes,
  ConflictError,
  NotFoundError,
  ValidationError,
  type ExecutionContext
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { EntityManager } from '@mikro-orm/core'
import { InvitationEntity, MembershipEntity, TenantRecord, type TenantType } from './entities.js'

/** Domain hook invoked inside the tenant transaction (IAM owner role/binding). */
export interface TenantInitializer {
  /** Required initializers run in the tenant transaction and must not call remote systems. */
  required(em: EntityManager, input: { tenantId: string; ownerUserId: string; applicationId: string }): Promise<void>
  /** Optional initializers run after commit, idempotently. */
  optional?(input: { tenantId: string; ownerUserId: string; applicationId: string }): Promise<void>
}

/** Dependencies and hooks for tenant lifecycle. */
export interface TenantServiceOptions {
  applicationId: string
  db: DatabaseService
  initializer?: TenantInitializer
  onDisabled?: (tenantId: string) => Promise<void> | void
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
  constructor(
    private readonly options: TenantServiceOptions
  ) {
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
    try {
      const tenant = await this.options.db.transaction(this.systemContext(), async (em) => {
        const existing = await em.findOne(TenantRecord, {
          applicationId: this.options.applicationId,
          code: input.code
        } as never)
        if (existing) throw new ConflictError(undefined, { field: 'code' })
        const record = em.create(TenantRecord, {
          applicationId: this.options.applicationId,
          name: input.name.trim(),
          code: input.code,
          type: input.type ?? 'TEAM',
          status: 'ACTIVE',
          attributesJson: input.attributes,
          createdBy: input.actorId ?? input.ownerUserId,
          updatedBy: input.actorId ?? input.ownerUserId
        } as never)
        em.persist(record)
        const membership = em.create(MembershipEntity, {
          tenantId: record.tenantId,
          userId: input.ownerUserId,
          status: 'ACTIVE',
          joinedAt: new Date()
        } as never)
        em.persist(membership)
        record.ownerMembershipId = membership.membershipId
        if (this.options.initializer) {
          await this.options.initializer.required(em, {
            tenantId: record.tenantId,
            ownerUserId: input.ownerUserId,
            applicationId: this.options.applicationId
          })
        }
        await em.flush()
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
      await this.audit({ action: 'TENANT_CREATED', tenantId: tenant.tenantId, actorId: input.ownerUserId, success: true, code: 'OK' })
      return this.toView(tenant)
    } catch (error) {
      if (error instanceof ConflictError) throw error
      if (/unique|duplicate/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'code' })
      await this.audit({ action: 'TENANT_CREATED', actorId: input.ownerUserId, success: false, code: 'CONFLICT' })
      throw error
    }
  }

  /** Read a tenant by id. */
  async get(tenantId: string): Promise<TenantView> {
    const tenant = await this.options.db.withEntityManager((em) =>
      em.findOne(TenantRecord, { tenantId: tenantId, applicationId: this.options.applicationId } as never)
    )
    if (!tenant) throw new NotFoundError()
    return this.toView(tenant)
  }

  /** List active tenants for a user. */
  async listForUser(userId: string): Promise<TenantView[]> {
    const memberships = await this.options.db.withEntityManager((em) =>
      em.find(MembershipEntity, { userId, status: 'ACTIVE' } as never)
    )
    if (memberships.length === 0) return []
    const ids = memberships.map((membership) => membership.tenantId)
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(TenantRecord, { tenantId: { $in: ids }, status: 'ACTIVE' } as never, {
        orderBy: { createdAt: 'asc' } as never
      })
    )
    return rows.map((row) => this.toView(row))
  }

  /** List tenants for operators. */
  async list(options: { includeDisabled?: boolean } = {}): Promise<TenantView[]> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(
        TenantRecord,
        {
          applicationId: this.options.applicationId,
          ...(options.includeDisabled ? {} : { status: { $ne: 'DISABLED' } })
        } as never,
        { orderBy: { createdAt: 'desc' } as never }
      )
    )
    return rows.map((row) => this.toView(row))
  }

  /** Disable a tenant without deleting data. */
  async disable(tenantId: string, actorId?: string): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async (em) => {
      const tenant = await em.findOne(TenantRecord, { tenantId: tenantId, applicationId: this.options.applicationId } as never)
      if (!tenant) throw new NotFoundError()
      if (tenant.status === 'DISABLED') return
      tenant.status = 'DISABLED'
      await em.flush()
    })
    if (this.options.onDisabled) await this.options.onDisabled(tenantId)
    await this.audit({ action: 'TENANT_DISABLED', tenantId, actorId, success: true, code: 'OK' })
  }

  /** Transfer the tenant owner membership. */
  async transferOwner(tenantId: string, newOwnerUserId: string, actorId?: string): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async (em) => {
      const tenant = await em.findOne(TenantRecord, { tenantId: tenantId, applicationId: this.options.applicationId } as never)
      if (!tenant) throw new NotFoundError()
      const membership = await em.findOne(MembershipEntity, { tenantId, userId: newOwnerUserId, status: 'ACTIVE' } as never)
      if (!membership) throw new NotFoundError()
      tenant.ownerMembershipId = membership.membershipId
      tenant.updatedBy = actorId ?? 'system'
      await em.flush()
    })
    await this.audit({ action: 'TENANT_OWNER_TRANSFERRED', tenantId, actorId, success: true, code: 'OK' })
  }

  /** List memberships for a tenant. */
  async memberships(tenantId: string): Promise<Array<{ id: string; userId: string; status: string; joinedAt: Date }>> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(MembershipEntity, { tenantId } as never, { orderBy: { joinedAt: 'asc' } as never })
    )
    return rows.map((row) => ({ id: row.membershipId, userId: row.userId, status: row.status, joinedAt: row.joinedAt }))
  }

  /** Find an active membership for authorization. */
  async findActiveMembership(userId: string, tenantId: string): Promise<{ id: string } | undefined> {
    return this.options.db.withEntityManager(async (em) => {
      const tenant = await em.findOne(TenantRecord, {
        tenantId: tenantId,
        applicationId: this.options.applicationId,
        status: 'ACTIVE'
      } as never)
      if (!tenant) return undefined
      const row = await em.findOne(MembershipEntity, { tenantId, userId, status: 'ACTIVE' } as never)
      return row ? { id: row.membershipId } : undefined
    })
  }

  /** Remove a non-owner member. */
  async removeMember(tenantId: string, userId: string, actorId?: string): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async (em) => {
      const tenant = await em.findOne(TenantRecord, { tenantId: tenantId } as never)
      if (!tenant) throw new NotFoundError()
      const membership = await em.findOne(MembershipEntity, { tenantId, userId } as never)
      if (!membership) throw new NotFoundError()
      if (tenant.ownerMembershipId === membership.membershipId) {
        throw new ConflictError(undefined, { reason: 'cannot remove the last owner' })
      }
      membership.status = 'REMOVED'
      await em.flush()
    })
    await this.audit({ action: 'MEMBER_REMOVED', tenantId, actorId, success: true, code: 'OK' })
  }

  /** Create a tenant invitation. */
  async invite(input: { tenantId: string; identity: string; invitedBy: string; ttlMs?: number; roleTemplateRef?: string }, token: string): Promise<{ id: string; expiresAt: Date }> {
    const tenant = await this.options.db.withEntityManager((em) => em.findOne(TenantRecord, { tenantId: input.tenantId } as never))
    if (!tenant || tenant.status !== 'ACTIVE') throw new NotFoundError()
    const expiresAt = new Date(Date.now() + (input.ttlMs ?? 7 * 24 * 60 * 60 * 1000))
    const invitation = await this.options.db.withEntityManager(async (em) => {
      const entity = em.create(InvitationEntity, {
        tenantId: input.tenantId,
        tokenHash: token,
        invitedIdentity: input.identity.trim().toLowerCase(),
        roleTemplateRef: input.roleTemplateRef,
        expiresAt,
        invitedBy: input.invitedBy,
        status: 'PENDING'
      } as never)
      em.persist(entity)
      await em.flush()
      return entity
    })
    return { id: invitation.invitationId, expiresAt }
  }

  /** Consume an invitation and activate membership. */
  async acceptInvitation(input: { tokenHash: string; userId: string }): Promise<{ tenantId: string; membershipId: string }> {
    return this.options.db.transaction(this.systemContext(), async (em) => {
      const invitation = await em.findOne(InvitationEntity, { tokenHash: input.tokenHash, status: 'PENDING' } as never)
      if (!invitation) throw new NotFoundError()
      if (invitation.expiresAt.getTime() <= Date.now()) throw new ConflictError(undefined, { reason: 'invitation expired' })
      const existing = await em.findOne(MembershipEntity, { tenantId: invitation.tenantId, userId: input.userId } as never)
      let membership = existing
      if (!membership) {
        membership = em.create(MembershipEntity, {
          tenantId: invitation.tenantId,
          userId: input.userId,
          status: 'ACTIVE',
          joinedAt: new Date(),
          invitedBy: invitation.invitedBy
        } as never)
        em.persist(membership)
      } else if (membership.status !== 'ACTIVE') {
        membership.status = 'ACTIVE'
      }
      invitation.status = 'CONSUMED'
      invitation.consumedAt = new Date()
      await em.flush()
      return { tenantId: invitation.tenantId, membershipId: membership.membershipId }
    })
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
