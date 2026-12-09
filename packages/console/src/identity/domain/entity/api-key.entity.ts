/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'

@Entity({ abstract: true })
/** Shared API key columns. */
export abstract class ApiKeyBase extends BaseEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 128 })
  keyHash!: string

  @Property({ type: 'string', length: 16 })
  prefix!: string

  @Property({ type: 'datetime', nullable: true })
  expiresAt?: Date

  @Property({ type: 'datetime', nullable: true })
  lastUsedAt?: Date

  @Property({ type: 'datetime', nullable: true })
  revokedAt?: Date
}
