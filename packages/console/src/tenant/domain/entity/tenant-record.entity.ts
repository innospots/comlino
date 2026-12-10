/**
 * Tenant, membership and invitation persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { ApplicationScopedEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import type { TenantType } from '../types/tenant-type.types.js'
import type { TenantStatus } from '../types/tenant-status.types.js'

@Entity({ tableName: 'ptl_tenant' })
@Unique({ properties: ['applicationId', 'code'] })
/** Tenant metadata and owner membership pointer. */
export class TenantRecord extends ApplicationScopedEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  tenantId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'tnt'
  }

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 16 })
  type: TenantType = 'TEAM'

  @Property({ type: 'string', length: 32, nullable: true })
  ownerMembershipId?: string

  @Property({ type: 'string', length: 16 })
  @Index()
  status: TenantStatus = 'ACTIVE'

  @Property({ type: 'json', nullable: true })
  attributesJson?: Record<string, unknown>
}
