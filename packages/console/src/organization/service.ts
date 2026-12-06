/**
 * Organization tree and membership service.
 */
import { CommonCodes, ConflictError, NotFoundError, ValidationError, buildTree, type TreeNode } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { OrganizationEntity, OrganizationMemberEntity } from './entity.js'
import { MembershipEntity } from '../tenant/entities.js'

/** Safe organization view. */
export interface OrganizationView {
  id: string
  tenantId: string
  parentId?: string
  code: string
  name: string
  status: string
}

/** Organization tree is an independent scope source, not a workspace parent. */
export class OrganizationService {
  constructor(
    private readonly options: { db: DatabaseService }
  ) {
  }

  /** Create an organization in the tenant tree. */
  async create(input: { tenantId: string; code: string; name: string; parentId?: string; actorId?: string }): Promise<OrganizationView> {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(input.code)) {
      throw new ValidationError([{ field: 'code', code: 'INVALID', message: 'invalid code' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (!input.name?.trim()) {
      throw new ValidationError([{ field: 'name', code: 'REQUIRED', message: 'name is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    return this.options.db.withEntityManager(async (em) => {
      if (input.parentId) {
        const parent = await em.findOne(OrganizationEntity, { organizationId: input.parentId, tenantId: input.tenantId } as never)
        if (!parent) throw new NotFoundError()
      }
      const existing = await em.findOne(OrganizationEntity, {
        tenantId: input.tenantId,
        parentId: input.parentId ?? null,
        code: input.code
      } as never)
      if (existing) throw new ConflictError(undefined, { field: 'code' })
      const entity = em.create(OrganizationEntity, {
        tenantId: input.tenantId,
        parentId: input.parentId,
        code: input.code,
        name: input.name.trim(),
        status: 'ACTIVE',
        createdBy: input.actorId ?? 'system',
        updatedBy: input.actorId ?? 'system'
      } as never)
      em.persist(entity)
      await em.flush()
      return this.toView(entity)
    })
  }

  /** List organizations for a tenant. */
  async list(tenantId: string): Promise<OrganizationView[]> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(OrganizationEntity, { tenantId } as never, { orderBy: { code: 'asc' } as never })
    )
    return rows.map((row) => this.toView(row))
  }

  /** Build the organization tree. */
  async tree(tenantId: string): Promise<TreeNode<OrganizationView>[]> {
    return buildTree(await this.list(tenantId))
  }

  /** Add or reactivate an organization member. */
  async addMember(input: { tenantId: string; organizationId: string; userId: string }): Promise<void> {
    await this.options.db.withEntityManager(async (em) => {
      const organization = await em.findOne(OrganizationEntity, {
        organizationId: input.organizationId,
        tenantId: input.tenantId
      } as never)
      if (!organization) throw new NotFoundError()
      const membership = await em.findOne(MembershipEntity, {
        tenantId: input.tenantId,
        userId: input.userId,
        status: 'ACTIVE'
      } as never)
      if (!membership) throw new NotFoundError()
      const existing = await em.findOne(OrganizationMemberEntity, {
        organizationId: input.organizationId,
        userId: input.userId
      } as never)
      if (existing) {
        existing.status = 'ACTIVE'
      } else {
        em.persist(
          em.create(OrganizationMemberEntity, {
            tenantId: input.tenantId,
            organizationId: input.organizationId,
            userId: input.userId,
            status: 'ACTIVE'
          } as never)
        )
      }
      await em.flush()
    })
  }

  /** Mark an organization member removed. */
  async removeMember(input: { tenantId: string; organizationId: string; userId: string }): Promise<void> {
    await this.options.db.withEntityManager(async (em) => {
      const member = await em.findOne(OrganizationMemberEntity, {
        tenantId: input.tenantId,
        organizationId: input.organizationId,
        userId: input.userId
      } as never)
      if (!member) throw new NotFoundError()
      member.status = 'REMOVED'
      await em.flush()
    })
  }

  /** List organization members. */
  async members(tenantId: string, organizationId: string): Promise<Array<{ userId: string; status: string }>> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(OrganizationMemberEntity, { tenantId, organizationId } as never)
    )
    return rows.map((row) => ({ userId: row.userId, status: row.status }))
  }

  private toView(row: OrganizationEntity): OrganizationView {
    return {
      id: row.organizationId,
      tenantId: row.tenantId,
      parentId: row.parentId,
      code: row.code,
      name: row.name,
      status: row.status
    }
  }
}
