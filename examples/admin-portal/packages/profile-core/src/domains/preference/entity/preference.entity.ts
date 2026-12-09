/**
 * Preference persistence. The table is shared by the portal and admin realms:
 * realm is a process identity, not a data boundary.
 */
import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, TenantEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'profile_preference' })
@Unique({ properties: ['tenantId', 'principalId'] })
export class PreferenceEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  preferenceId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'prf'
  }

  /** User or service principal the preferences belong to inside the tenant. */
  @Property({ type: 'string', length: FIELD_LENGTH.id })
  @Index()
  principalId!: string

  @Property({ type: 'string', length: 128 })
  displayName!: string

  @Property({ type: 'string', length: 32 })
  locale!: string

  @Property({ type: 'string', length: 64 })
  timezone!: string
}
