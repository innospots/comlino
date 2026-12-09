/**
 * Organization tree persistence.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, TenantEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

/** Tenant-scoped organization tree node. */
@Entity({ tableName: 'ptl_organization' })
@Unique({ properties: ['tenantId', 'parentId', 'code'] })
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
