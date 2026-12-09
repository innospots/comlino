/**
 * Audit and login-log persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'cm_security_event' })
@Unique({ properties: ['eventId'] })
/** Security event log shared by both realms. */
export class SecurityEventEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  securityEventId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'sec'
  }

  @Property({ type: 'string', length: 64 })
  applicationId!: string

  @Property({ type: 'string', length: 16 })
  realm!: 'admin' | 'portal' | 'standalone'

  @Property({ type: 'string', length: 64 })
  type!: string

  @Property({ type: 'string', length: 16 })
  severity: 'INFO' | 'WARN' | 'CRITICAL' = 'INFO'

  @Property({ type: 'string', length: 256, nullable: true })
  actorId?: string

  @Property({ type: 'json', nullable: true })
  detailJson?: Record<string, unknown>

  @Property({ type: 'string', length: 256 })
  eventId!: string

  @Property({ type: 'datetime' })
  occurredAt: Date = new Date()
}
