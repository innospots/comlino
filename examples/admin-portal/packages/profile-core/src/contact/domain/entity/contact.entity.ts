/** Contact persistence, shared by the portal and admin realms. */
import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, TenantEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'profile_contact' })
@Unique({ properties: ['tenantId', 'principalId'] })
export class ContactEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  contactId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'pct'
  }

  @Property({ type: 'string', length: FIELD_LENGTH.id })
  @Index()
  principalId!: string

  @Property({ type: 'string', length: 256, nullable: true })
  email?: string

  @Property({ type: 'string', length: 32, nullable: true })
  phone?: string

  @Property({ type: 'string', length: 256, nullable: true })
  website?: string
}
