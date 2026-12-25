import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'cm_otp' })
@Index({ properties: ['applicationId', 'realm', 'purpose', 'channel', 'target', 'status'] })
/** Shared one-time verification code table for all identity realms. */
export class OtpEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  otpId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'otp'
  }

  @Property({ type: 'string', length: FIELD_LENGTH.small })
  applicationId!: string

  @Property({ type: 'string', length: FIELD_LENGTH.tiny })
  realm!: 'admin' | 'portal'

  @Property({ type: 'string', length: FIELD_LENGTH.short })
  purpose!: 'password_reset' | 'register' | 'bind_email' | 'bind_phone'

  @Property({ type: 'string', length: FIELD_LENGTH.tiny })
  channel!: 'email' | 'sms'

  @Property({ type: 'string', length: FIELD_LENGTH.large })
  target!: string

  @Property({ type: 'string', length: FIELD_LENGTH.id, nullable: true })
  @Index()
  userId?: string

  @Property({ type: 'string', length: FIELD_LENGTH.medium })
  @Index()
  codeHash!: string

  @Property({ type: 'string', length: FIELD_LENGTH.tiny })
  status: 'ACTIVE' | 'CONSUMED' | 'REVOKED' = 'ACTIVE'

  @Property({ type: 'integer' })
  attempts = 0

  @Property({ type: 'datetime' })
  expiresAt!: Date

  @Property({ type: 'datetime', nullable: true })
  consumedAt?: Date
}
