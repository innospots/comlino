/**
 * Organization membership persistence.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

/** Membership of one user in one organization node. */
@Entity({ tableName: 'ptl_org_member' })
@Unique({ properties: ['organizationId', 'userId'] })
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
