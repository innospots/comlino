/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'

@Entity({ abstract: true })
/** Shared password credential columns. */
export abstract class CredentialBase extends BaseEntity {
  @Property({ type: 'string', length: 64 })
  applicationId!: string

  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 32 })
  type: 'password' | 'api_key' = 'password'

  @Property({ type: 'string', length: 256 })
  identifier!: string

  @Property({ type: 'string', length: 512 })
  secretHash!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'REVOKED' = 'ACTIVE'

  @Property({ type: 'datetime', nullable: true })
  expiresAt?: Date

  @Property({ type: 'datetime', nullable: true })
  lastUsedAt?: Date
}
