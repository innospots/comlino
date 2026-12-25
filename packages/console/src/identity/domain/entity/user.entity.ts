/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { ApplicationScopedEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import type { UserStatus } from '../types/user-status.types.js'

/** Shared user fields; concrete tables are prefixed per identity realm. */
@Entity({ abstract: true })
/** Shared user columns for realm-specific user tables. */
export abstract class UserBase extends ApplicationScopedEntity {
  abstract userId: string

  @Property({ type: 'string', length: 128 })
  usernameNormalized!: string

  @Property({ type: 'string', length: 128 })
  displayName!: string

  @Property({ type: 'string', length: 256, nullable: true })
  emailNormalized?: string

  @Property({ type: 'string', length: FIELD_LENGTH.small, nullable: true })
  phoneNormalized?: string

  @Property({ type: 'string', length: 16 })
  status: UserStatus = 'ACTIVE'

  @Property({ type: 'string', length: 16 })
  locale = 'zh-CN'

  @Property({ type: 'string', length: 64 })
  timezone = 'UTC'

  @Property({ type: 'datetime', nullable: true })
  lastLoginAt?: Date

  /**
   * True when the current password was provisioned (bootstrap default or admin
   * reset) and must be replaced before the account can be used normally.
   */
  @Property({ type: 'boolean' })
  passwordChangeRequired = false
}
