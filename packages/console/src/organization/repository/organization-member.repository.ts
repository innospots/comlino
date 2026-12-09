import type { AuthorizationContext } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { TenantRepository } from '@comlino/core/database'
import { ORGANIZATION_LIST, ORGANIZATION_MEMBER_ADD } from '../domain/constants/organization.constants.js'
import { OrganizationMemberEntity } from '../domain/entity/index.js'

/**
 * Member rows of the organization tree.
 *
 * `organizationId` is in the framework's protected-field set because it can be a
 * scope column elsewhere. On this entity it is a **reference to the parent node**,
 * so the create path re-adds it explicitly and only it.
 */
class OrganizationMemberRepository extends TenantRepository<OrganizationMemberEntity> {
  protected override prepareCreate(
    context: AuthorizationContext,
    data: Record<string, unknown>
  ): Record<string, unknown> {
    const payload = super.prepareCreate(context, data)
    const organizationId = data.organizationId
    if (typeof organizationId === 'string' && organizationId.length > 0) {
      payload.organizationId = organizationId
    }
    return payload
  }
}

/** Reads and writes member rows for the caller's tenant. */
export class OrganizationMemberStore {
  private readonly read: TenantRepository<OrganizationMemberEntity>
  private readonly write: OrganizationMemberRepository

  constructor(db: DatabaseService) {
    this.read = new TenantRepository<OrganizationMemberEntity>(db, {
      entity: OrganizationMemberEntity,
      resource: ORGANIZATION_LIST,
      idField: 'organizationMemberId'
    })
    this.write = new OrganizationMemberRepository(db, {
      entity: OrganizationMemberEntity,
      resource: ORGANIZATION_MEMBER_ADD,
      idField: 'organizationMemberId',
      creatableFields: ['organizationId', 'userId', 'status'],
      updatableFields: ['status']
    })
  }

  /** Member rows of one node. */
  async list(context: AuthorizationContext, organizationId: string): Promise<OrganizationMemberEntity[]> {
    return (await this.read.find(context, { organizationId } as never)) as OrganizationMemberEntity[]
  }

  /** One member row. */
  async find(
    context: AuthorizationContext,
    organizationId: string,
    userId: string
  ): Promise<OrganizationMemberEntity | null> {
    return (await this.write.findOne(
      context,
      { organizationId, userId } as never
    )) as OrganizationMemberEntity | null
  }

  /** Create or reactivate a member row. */
  async save(
    context: AuthorizationContext,
    input: { organizationId: string; userId: string; status: 'ACTIVE' | 'REMOVED' }
  ): Promise<void> {
    const existing = await this.find(context, input.organizationId, input.userId)
    if (existing) {
      await this.write.update(context, existing.organizationMemberId, { status: input.status })
      return
    }
    await this.write.create(context, { ...input })
  }
}
