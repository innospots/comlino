/**
 * Audit and login-log persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { ApplicationScopedEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'

@Entity({ abstract: true })
/** Shared login-audit columns for Admin/Portal tables. */
export abstract class LoginLogBase extends ApplicationScopedEntity {
  abstract loginLogId: string

  @Property({ type: 'string', length: 256 })
  eventId!: string

  @Property({ type: 'string', length: 32, nullable: true })
  userId?: string

  @Property({ type: 'string', length: 128, nullable: true })
  username?: string

  @Property({ type: 'boolean' })
  success!: boolean

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 64, nullable: true })
  ip?: string

  @Property({ type: 'string', length: 256, nullable: true })
  userAgent?: string

  @Property({ type: 'datetime' })
  @Index()
  occurredAt: Date = new Date()
}
