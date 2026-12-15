/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'

@Entity({ abstract: true })
/** Shared session columns. */
export abstract class SessionBase extends BaseEntity {
  abstract sessionId: string

  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 128 })
  sessionHash!: string

  @Property({ type: 'datetime' })
  issuedAt: Date = new Date()

  @Property({ type: 'datetime' })
  expiresAt!: Date

  @Property({ type: 'datetime', nullable: true })
  revokedAt?: Date

  @Property({ type: 'integer' })
  authVersion = 1

  @Property({ type: 'string', length: 128, nullable: true })
  csrfHash?: string

  @Property({ type: 'string', length: 64, nullable: true })
  ip?: string

  @Property({ type: 'string', length: 256, nullable: true })
  userAgent?: string

  /** Current data scope; nullable when the user has not selected one yet. */
  @Property({ type: 'string', length: 32, nullable: true })
  tenantId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  workspaceId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  projectId?: string

  /** -1 marks a session created before scope storage existed (legacy fallback). */
  @Property({ type: 'integer' })
  scopeVersion = 0

  @Property({ type: 'datetime', nullable: true })
  scopeUpdatedAt?: Date
}
