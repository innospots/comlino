/**
 * Tenant, membership and invitation persistence entities.
 */
import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

/** Tenant lifecycle status. */
export type TenantStatus = 'ACTIVE' | 'DISABLED' | 'ARCHIVED'
/** Tenant type classification. */
export type TenantType = 'PERSONAL' | 'TEAM' | 'ENTERPRISE'

@Entity({ tableName: 'ptl_tenant' })
@Unique({ properties: ['applicationId', 'code'] })
/** Tenant metadata and owner membership pointer. */
export class TenantRecord extends AdminEntity {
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

@Entity({ tableName: 'ptl_membership' })
@Unique({ properties: ['tenantId', 'userId'] })
/** User membership in a tenant. */
export class MembershipEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  membershipId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'mbr'
  }

  @Property({ type: 'string', length: 32 })
  @Index()
  tenantId!: string

  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'REMOVED' | 'INVITED' = 'ACTIVE'

  @Property({ type: 'datetime' })
  joinedAt: Date = new Date()

  @Property({ type: 'string', length: 32, nullable: true })
  invitedBy?: string
}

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

/** All tenant persistence entities. */
export const TENANT_ENTITIES = [TenantRecord, MembershipEntity, InvitationEntity]
