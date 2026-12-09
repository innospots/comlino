/**
 * Audit persistence and AuditPort adapter.
 *
 * Operation/login/security events are idempotent by stable event id; HTTP outcome
 * auditing is separate from business audit. Details are sanitized before storage.
 */
import { randomUUID } from 'node:crypto'
import { sanitizeForLog } from '@comlino/core/logging'
import { normalizePageQuery, type PageQuery, type PageResult } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { AuditPort, AuditRecordInput } from '@comlino/service'
import {
  AdminLoginLogEntity,
  AdminOperationLogEntity,
  PortalLoginLogEntity,
  PortalOperationLogEntity,
  SecurityEventEntity
} from '../domain/entity/index.js'

/** Dependencies and realm for audit persistence. */
export interface AuditServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  db: DatabaseService
}

/** Safe operation-audit view returned by queries. */
export interface OperationAuditView {
  id: string
  eventId: string
  actorId: string
  action: string
  resource: string
  targetId?: string
  scopeKey: string
  tenantId: string
  resultCode: string
  success: boolean
  requestId?: string
  traceId?: string
  durationMs?: number
  occurredAt: Date
}

/**
 * Audit persistence. Critical success audit can be written inside the business
 * transaction; HTTP outcome audit is written after the response result. Event
 * ids are stable so retries do not duplicate records.
 */
export class AuditService {
  private readonly operationEntity: typeof AdminOperationLogEntity | typeof PortalOperationLogEntity
  private readonly loginEntity: typeof AdminLoginLogEntity | typeof PortalLoginLogEntity

  constructor(
    private readonly options: AuditServiceOptions
  ) {
    this.operationEntity = options.realm === 'admin' ? AdminOperationLogEntity : PortalOperationLogEntity
    this.loginEntity = options.realm === 'admin' ? AdminLoginLogEntity : PortalLoginLogEntity
  }

  /** AuditPort adapter used by the HTTP adapter. */
  asAuditPort(): AuditPort {
    return {
      record: (input) => this.recordHttpAudit(input)
    }
  }

  /** Persist an idempotent operation audit event. */
  async record(input: {
    eventId?: string
    actorId: string
    actorKind?: string
    action: string
    resource: string
    targetId?: string
    scopeKey: string
    tenantId?: string
    code: string
    success: boolean
    requestId?: string
    traceId?: string
    durationMs?: number
    detail?: Record<string, unknown>
    occurredAt?: Date
  }): Promise<void> {
    const eventId = input.eventId ?? randomUUID()
    try {
      await this.options.db.withEntityManager(async (em) => {
        const existing = await em.findOne(this.operationEntity, { eventId } as never)
        if (existing) return
        em.persist(
          em.create(this.operationEntity, {
            applicationId: this.options.applicationId,
            eventId,
            actorId: input.actorId,
            actorKind: input.actorKind ?? 'user',
            action: input.action,
            resource: input.resource,
            targetId: input.targetId,
            scopeKey: input.scopeKey,
            tenantId: input.tenantId ?? '',
            resultCode: input.code,
            success: input.success,
            requestId: input.requestId,
            traceId: input.traceId,
            durationMs: input.durationMs,
            detailJson: input.detail ? (sanitizeForLog(input.detail) as Record<string, unknown>) : undefined,
            occurredAt: input.occurredAt ?? new Date(),
            createdBy: input.actorId,
            updatedBy: input.actorId
          } as never)
        )
        await em.flush()
      })
    } catch (error) {
      // Duplicate event ids are idempotent; other failures are surfaced for
      // critical operations by the caller.
      if (!/unique|duplicate/i.test((error as Error).message)) throw error
    }
  }

  /** Persist an idempotent login audit event. */
  async recordLogin(input: {
    eventId?: string
    userId?: string
    username?: string
    success: boolean
    code: string
    ip?: string
    userAgent?: string
  }): Promise<void> {
    const eventId = input.eventId ?? randomUUID()
    try {
      await this.options.db.withEntityManager(async (em) => {
        const existing = await em.findOne(this.loginEntity, { eventId } as never)
        if (existing) return
        em.persist(
          em.create(this.loginEntity, {
            applicationId: this.options.applicationId,
            eventId,
            userId: input.userId,
            username: input.username,
            success: input.success,
            code: input.code,
            ip: input.ip,
            userAgent: input.userAgent,
            occurredAt: new Date(),
            createdBy: input.userId ?? 'anonymous',
            updatedBy: input.userId ?? 'anonymous'
          } as never)
        )
        await em.flush()
      })
    } catch (error) {
      if (!/unique|duplicate/i.test((error as Error).message)) throw error
    }
  }

  /** Persist a sanitized security event. */
  async recordSecurity(input: {
    eventId?: string
    type: string
    severity?: 'INFO' | 'WARN' | 'CRITICAL'
    actorId?: string
    detail?: Record<string, unknown>
  }): Promise<void> {
    try {
      await this.options.db.withEntityManager(async (em) => {
        em.persist(
          em.create(SecurityEventEntity, {
            applicationId: this.options.applicationId,
            realm: this.options.realm,
            type: input.type,
            severity: input.severity ?? 'INFO',
            actorId: input.actorId,
            detailJson: input.detail ? (sanitizeForLog(input.detail) as Record<string, unknown>) : undefined,
            eventId: input.eventId ?? randomUUID(),
            occurredAt: new Date()
          } as never)
        )
        await em.flush()
      })
    } catch (error) {
      if (!/unique|duplicate/i.test((error as Error).message)) throw error
    }
  }

  /** Query operation audit events. */
  async listOperations(filter: {
    tenantId?: string
    actorId?: string
    action?: string
    resource?: string
    success?: boolean
    from?: Date
    to?: Date
    query?: Partial<PageQuery>
  }): Promise<PageResult<OperationAuditView>> {
    const query = normalizePageQuery(filter.query ?? {}, {
      allowedSorts: ['occurredAt', 'operationLogId'],
      defaultSort: [{ field: 'occurredAt', direction: 'desc' }]
    })
    const where: Record<string, unknown> = { applicationId: this.options.applicationId }
    if (filter.tenantId) where.tenantId = filter.tenantId
    if (filter.actorId) where.actorId = filter.actorId
    if (filter.action) where.action = filter.action
    if (filter.resource) where.resource = filter.resource
    if (filter.success !== undefined) where.success = filter.success
    if (filter.from || filter.to) {
      where.occurredAt = {
        ...(filter.from ? { $gte: filter.from } : {}),
        ...(filter.to ? { $lte: filter.to } : {})
      }
    }
    const orderBy = Object.fromEntries(query.sort?.map((sort) => [sort.field, sort.direction]) ?? [])
    const [items, total] = await this.options.db.withEntityManager((em) =>
      em.findAndCount(this.operationEntity, where as never, {
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        orderBy: orderBy as never
      })
    )
    return {
      items: items.map((row) => ({
        id: row.operationLogId,
        eventId: row.eventId,
        actorId: row.actorId,
        action: row.action,
        resource: row.resource,
        targetId: row.targetId,
        scopeKey: row.scopeKey,
        tenantId: row.tenantId,
        resultCode: row.resultCode,
        success: row.success,
        requestId: row.requestId,
        traceId: row.traceId,
        durationMs: row.durationMs,
        occurredAt: row.occurredAt
      })),
      total,
      page: query.page,
      pageSize: query.pageSize
    }
  }

  /** Query login audit events. */
  async listLogins(filter: { userId?: string; success?: boolean; query?: Partial<PageQuery> } = {}): Promise<PageResult<Record<string, unknown>>> {
    const query = normalizePageQuery(filter.query ?? {}, {
      allowedSorts: ['occurredAt', 'loginLogId'],
      defaultSort: [{ field: 'occurredAt', direction: 'desc' }]
    })
    const where: Record<string, unknown> = { applicationId: this.options.applicationId }
    if (filter.userId) where.userId = filter.userId
    if (filter.success !== undefined) where.success = filter.success
    const orderBy = Object.fromEntries(query.sort?.map((sort) => [sort.field, sort.direction]) ?? [])
    const [items, total] = await this.options.db.withEntityManager((em) =>
      em.findAndCount(this.loginEntity, where as never, {
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        orderBy: orderBy as never
      })
    )
    return {
      items: items.map((row) => ({
        id: row.loginLogId,
        userId: row.userId,
        username: row.username,
        success: row.success,
        code: row.code,
        ip: row.ip,
        occurredAt: row.occurredAt
      })),
      total,
      page: query.page,
      pageSize: query.pageSize
    }
  }

  private async recordHttpAudit(input: AuditRecordInput): Promise<void> {
    const scopeKey = input.context.scope.type === 'system'
      ? 'system'
      : input.context.scope.type === 'platform'
        ? 'platform'
        : `${input.context.scope.type}:${
            'tenantId' in input.context.scope ? input.context.scope.tenantId : ''
          }`
    await this.record({
      actorId: input.context.principal.id,
      actorKind: input.context.principal.kind,
      action: input.declaration.action,
      resource: input.declaration.resource,
      targetId: input.targetId,
      scopeKey,
      tenantId: 'tenantId' in input.context.scope ? input.context.scope.tenantId : '',
      code: input.code,
      success: input.success,
      requestId: input.requestId,
      traceId: input.traceId,
      durationMs: input.durationMs,
      detail: input.detail,
      eventId: `${input.requestId}:${input.declaration.action}:${input.targetId ?? 'none'}`
    })
  }
}
