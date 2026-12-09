/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import type { UserStatus } from './user-status.types.js'

/** Shared user fields; concrete tables are prefixed per identity realm. */
@Entity({ abstract: true })
/** Shared user columns for realm-specific user tables. */
export abstract class UserBase extends AdminEntity {
  @Property({ type: 'string', length: 128 })
  usernameNormalized!: string

  @Property({ type: 'string', length: 128 })
  displayName!: string

  @Property({ type: 'string', length: 256, nullable: true })
  emailNormalized?: string

  @Property({ type: 'string', length: 16 })
  status: UserStatus = 'ACTIVE'

  @Property({ type: 'string', length: 16 })
  locale = 'zh-CN'

  @Property({ type: 'string', length: 64 })
  timezone = 'UTC'

  @Property({ type: 'datetime', nullable: true })
  lastLoginAt?: Date
}
