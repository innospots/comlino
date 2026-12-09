/**
 * Tenant, membership and invitation persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'ptl_invitation' })
@Unique({ properties: ['tokenHash'] })
/** Tenant invitation with hashed token. */
export class InvitationEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  invitationId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'inv'
  }

  @Property({ type: 'string', length: 32 })
  @Index()
  tenantId!: string

  @Property({ type: 'string', length: 128 })
  tokenHash!: string

  @Property({ type: 'string', length: 256 })
  invitedIdentity!: string

  @Property({ type: 'string', length: 64, nullable: true })
  roleTemplateRef?: string

  @Property({ type: 'datetime' })
  expiresAt!: Date

  @Property({ type: 'datetime', nullable: true })
  consumedAt?: Date

  @Property({ type: 'string', length: 32, nullable: true })
  invitedBy?: string

  @Property({ type: 'string', length: 16 })
  status: 'PENDING' | 'CONSUMED' | 'REVOKED' = 'PENDING'
}
