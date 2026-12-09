/**
 * Tenant, membership and invitation persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'ptl_tenant_profile' })
@Unique({ properties: ['tenantId'] })
/** Optional 1:1 profile for every tenant type (personal/team/organization/enterprise). */
export class TenantProfileEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  tenantProfileId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'tpf'
  }

  @Property({ type: 'string', length: 32 })
  @Index()
  tenantId!: string

  @Property({ type: 'string', length: 128, nullable: true })
  displayName?: string

  @Property({ type: 'string', length: 512, nullable: true })
  avatar?: string

  @Property({ type: 'string', length: 1024, nullable: true })
  description?: string

  @Property({ type: 'string', length: 128, nullable: true })
  contactName?: string

  @Property({ type: 'string', length: 256, nullable: true })
  contactEmail?: string

  @Property({ type: 'string', length: 16, nullable: true })
  locale?: string

  @Property({ type: 'string', length: 64, nullable: true })
  timezone?: string

  @Property({ type: 'string', length: 256, nullable: true })
  legalName?: string

  @Property({ type: 'string', length: 128, nullable: true })
  registrationNo?: string

  @Property({ type: 'string', length: 128, nullable: true })
  industry?: string

  @Property({ type: 'string', length: 512, nullable: true })
  address?: string

  @Property({ type: 'json', nullable: true })
  metadataJson?: Record<string, unknown>
}
