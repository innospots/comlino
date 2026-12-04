/**
 * Audit and login-log persistence entities.
 */
import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ abstract: true })
/** Shared operation-audit columns for Admin/Portal tables. */
export abstract class OperationLogBase extends AdminEntity {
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

@Entity({ tableName: 'adm_operation_log' })
@Unique({ properties: ['eventId'] })
/** Admin operation audit table. */
export class AdminOperationLogEntity extends OperationLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  operationLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'opl'
  }

}

@Entity({ tableName: 'ptl_operation_log' })
@Unique({ properties: ['eventId'] })
/** Portal operation audit table. */
export class PortalOperationLogEntity extends OperationLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  operationLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'opl'
  }

}

@Entity({ abstract: true })
/** Shared login-audit columns for Admin/Portal tables. */
export abstract class LoginLogBase extends AdminEntity {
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

@Entity({ tableName: 'adm_login_log' })
@Unique({ properties: ['eventId'] })
/** Admin login audit table. */
export class AdminLoginLogEntity extends LoginLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  loginLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'lgl'
  }

}

@Entity({ tableName: 'ptl_login_log' })
@Unique({ properties: ['eventId'] })
/** Portal login audit table. */
export class PortalLoginLogEntity extends LoginLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  loginLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'lgl'
  }

}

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

/** All audit entities registered in both realms. */
export const ALL_AUDIT_ENTITIES = [
  AdminOperationLogEntity,
  PortalOperationLogEntity,
  AdminLoginLogEntity,
  PortalLoginLogEntity,
  SecurityEventEntity
]
