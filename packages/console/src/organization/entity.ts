/**
 * Organization tree persistence entities.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, TenantEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'ptl_organization' })
@Unique({ properties: ['tenantId', 'parentId', 'code'] })
/** Tenant-scoped organization tree node. */
export class OrganizationEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  organizationId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'org'
  }

  @Property({ type: 'string', length: 32, nullable: true })
  parentId?: string

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'DISABLED' = 'ACTIVE'
}

@Entity({ tableName: 'ptl_org_member' })
@Unique({ properties: ['organizationId', 'userId'] })
/** Organization membership row. */
export class OrganizationMemberEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  organizationMemberId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'omr'
  }

  @Property({ type: 'string', length: 32 })
  tenantId!: string

  @Property({ type: 'string', length: 32 })
  organizationId!: string

  @Property({ type: 'string', length: 32 })
  userId!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'REMOVED' = 'ACTIVE'
}

/** All organization persistence entities. */
export const ORGANIZATION_ENTITIES = [OrganizationEntity, OrganizationMemberEntity]
