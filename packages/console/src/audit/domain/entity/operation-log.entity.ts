/**
 * Audit and login-log persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { ApplicationScopedEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'

@Entity({ abstract: true })
/** Shared operation-audit columns for Admin/Portal tables. */
export abstract class OperationLogBase extends ApplicationScopedEntity {
  abstract operationLogId: string

  @Property({ type: 'string', length: 256 })
  eventId!: string

  @Property({ type: 'string', length: 32 })
  actorId!: string

  @Property({ type: 'string', length: 16 })
  actorKind!: string

  @Property({ type: 'string', length: 64 })
  action!: string

  @Property({ type: 'string', length: 256 })
  @Index()
  resource!: string

  @Property({ type: 'string', length: 128, nullable: true })
  targetId?: string

  @Property({ type: 'string', length: 128 })
  scopeKey!: string

  @Property({ type: 'string', length: 32 })
  tenantId = ''

  @Property({ type: 'string', length: 64 })
  resultCode!: string

  @Property({ type: 'boolean' })
  success!: boolean

  @Property({ type: 'string', length: 128, nullable: true })
  requestId?: string

  @Property({ type: 'string', length: 128, nullable: true })
  traceId?: string

  @Property({ type: 'number', nullable: true })
  durationMs?: number

  @Property({ type: 'json', nullable: true })
  detailJson?: Record<string, unknown>

  @Property({ type: 'datetime' })
  @Index()
  occurredAt: Date = new Date()
}
