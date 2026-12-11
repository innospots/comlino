import { PortalOperationLogEntity, PortalUserEntity } from '@comlino/console'
/**
 * Admin operations service.
 *
 * Reads/controls Portal business data through shared Console services or shared
 * Portal entities owned by Console. It never calls the Portal HTTP API. Every
 * operation requires an explicit operations resource at system scope.
 */
import {
  normalizePageQuery,
  type PageQuery,
  type PageResult
} from '@comlino/base'
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
import {
  type TenantService
} from '@comlino/console'

/** Portal entities required for read-only operations views. */
export const ADMIN_OPERATION_ENTITIES = [PortalUserEntity, PortalOperationLogEntity]

/** Apply a normalized, whitelisted sort to an in-memory admin result. */
function sortRows<T extends Record<string, unknown>>(rows: T[], sort: PageQuery['sort']): T[] {
  if (!sort?.length) return rows
  return [...rows].sort((left, right) => {
    for (const item of sort) {
      const a = left[item.field]
      const b = right[item.field]
      if (a === b) continue
      if (a === undefined || a === null) return 1
      if (b === undefined || b === null) return -1
      const result =
        a instanceof Date || b instanceof Date
          ? new Date(a as string | Date).getTime() - new Date(b as string | Date).getTime()
          : String(a).localeCompare(String(b))
      if (result !== 0) return item.direction === 'desc' ? -result : result
    }
    return 0
  })
}

/**
 * Admin operations read Portal data through shared Console domain services or
 * shared Portal tables. They never call the Portal HTTP service.
 */
export class AdminOperationsService {
  private readonly users: BoundaryRepository<PortalUserEntity>
  private readonly audit: BoundaryRepository<PortalOperationLogEntity>

  constructor(
    private readonly options: {
      applicationId: string
      db: DatabaseService
      tenants: TenantService
    }
  ) {
    this.users = options.db.boundaryRepository(PortalUserEntity, { applicationId: options.applicationId })
    this.audit = options.db.boundaryRepository(PortalOperationLogEntity, { applicationId: options.applicationId })
  }

  /** List tenants across the platform in a stable page. */
  async listTenants(query: Partial<PageQuery> = {}): Promise<PageResult<Record<string, unknown>>> {
    const page = normalizePageQuery(query, {
      allowedSorts: ['createdAt', 'tenantId', 'name'],
      defaultSort: [{ field: 'createdAt', direction: 'asc' }, { field: 'tenantId', direction: 'asc' }]
    })
    const all = await this.options.tenants.list({ includeDisabled: true })
    const start = (page.page - 1) * page.pageSize
    const sort = page.sort?.map((item) => (item.field === 'tenantId' ? { ...item, field: 'id' } : item))
    const sorted = sortRows(all as unknown as Array<Record<string, unknown>>, sort)
    return {
      items: sorted.slice(start, start + page.pageSize).map((tenant) => ({ ...tenant })),
      total: all.length,
      page: page.page,
      pageSize: page.pageSize
    }
  }

  /** Read one tenant for an operator. */
  async getTenant(tenantId: string): Promise<Record<string, unknown>> {
    return { ...(await this.options.tenants.get(tenantId)) }
  }

  /** Disable a tenant without deleting Portal business data. */
  async disableTenant(tenantId: string, actorId: string): Promise<void> {
    await this.options.tenants.disable(tenantId, actorId)
  }

  /** List Portal users through the shared Portal table with an explicit application filter. */
  async listPortalUsers(query: Partial<PageQuery> & { status?: string } = {}): Promise<PageResult<Record<string, unknown>>> {
    const page = normalizePageQuery(query, {
      allowedSorts: ['createdAt', 'userId', 'usernameNormalized'],
      defaultSort: [{ field: 'createdAt', direction: 'asc' }, { field: 'userId', direction: 'asc' }]
    })
    const [items, total] = await this.users.findAndCount(
      { ...(query.status ? { status: query.status } : {}) } as Parameters<
        BoundaryRepository<PortalUserEntity>['findAndCount']
      >[0],
      {
        limit: page.pageSize,
        offset: (page.page - 1) * page.pageSize,
        orderBy: Object.fromEntries(page.sort?.map((sort) => [sort.field, sort.direction]) ?? [])
      }
    )
    return {
      items: items.map((user) => ({
        id: user.userId,
        username: user.usernameNormalized,
        displayName: user.displayName,
        email: user.emailNormalized,
        status: user.status,
        lastLoginAt: user.lastLoginAt
      })),
      total,
      page: page.page,
      pageSize: page.pageSize
    }
  }

  /** Read Portal operation audit entries for operator review. */
  async listPortalAudit(filter: {
    tenantId?: string
    actorId?: string
    action?: string
    success?: boolean
    query?: Partial<PageQuery>
  } = {}): Promise<PageResult<Record<string, unknown>>> {
    const page = normalizePageQuery(filter.query ?? {}, {
      allowedSorts: ['occurredAt', 'operationLogId'],
      defaultSort: [{ field: 'occurredAt', direction: 'desc' }, { field: 'operationLogId', direction: 'asc' }]
    })
    const [items, total] = await this.audit.findAndCount(
      {
        ...(filter.tenantId ? { tenantId: filter.tenantId } : {}),
        ...(filter.actorId ? { actorId: filter.actorId } : {}),
        ...(filter.action ? { action: filter.action } : {}),
        ...(filter.success !== undefined ? { success: filter.success } : {})
      } as Parameters<BoundaryRepository<PortalOperationLogEntity>['findAndCount']>[0],
      {
        limit: page.pageSize,
        offset: (page.page - 1) * page.pageSize,
        orderBy: Object.fromEntries(page.sort?.map((sort) => [sort.field, sort.direction]) ?? [])
      }
    )
    return {
      items: items.map((row) => ({
        id: row.operationLogId,
        eventId: row.eventId,
        actorId: row.actorId,
        action: row.action,
        resource: row.resource,
        targetId: row.targetId,
        tenantId: row.tenantId,
        code: row.resultCode,
        success: row.success,
        occurredAt: row.occurredAt
      })),
      total,
      page: page.page,
      pageSize: page.pageSize
    }
  }
}
