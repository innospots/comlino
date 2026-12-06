/**
 * Admin operations service and endpoints.
 *
 * Reads/controls Portal business data through shared Console services or shared
 * Portal tables. It never calls the Portal HTTP API. Every operation requires an
 * explicit operations resource at system scope.
 */
import type { Context } from 'cordis'
import {
  normalizePageQuery,
  type PageQuery,
  type PageResult
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { ApiRegistry } from '@comlino/service'
import {
  PortalOperationLogEntity,
  PortalUserEntity,
  type IamService,
  type TenantService
} from '@comlino/console'

/** Portal entities required for read-only operations views. */
export const ADMIN_OPERATION_ENTITIES = [PortalUserEntity, PortalOperationLogEntity]

/** Dependencies for the Admin operations component. */
export interface AdminOperationsOptions {
  applicationId: string
}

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
  constructor(
    private readonly options: {
      applicationId: string
      db: DatabaseService
      tenants: TenantService
    }
  ) {}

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
    const where: Record<string, unknown> = { applicationId: this.options.applicationId }
    if (query.status) where.status = query.status
    const [items, total] = await this.options.db.withEntityManager((em) =>
      em.findAndCount(PortalUserEntity, where as never, {
        limit: page.pageSize,
        offset: (page.page - 1) * page.pageSize,
        orderBy: Object.fromEntries(page.sort?.map((sort) => [sort.field, sort.direction]) ?? []) as never
      })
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
    const where: Record<string, unknown> = { applicationId: this.options.applicationId }
    if (filter.tenantId) where.tenantId = filter.tenantId
    if (filter.actorId) where.actorId = filter.actorId
    if (filter.action) where.action = filter.action
    if (filter.success !== undefined) where.success = filter.success
    const [items, total] = await this.options.db.withEntityManager((em) =>
      em.findAndCount(PortalOperationLogEntity, where as never, {
        limit: page.pageSize,
        offset: (page.page - 1) * page.pageSize,
        orderBy: Object.fromEntries(page.sort?.map((sort) => [sort.field, sort.direction]) ?? []) as never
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

/** Build the Admin operations Cordis component. */
export function createAdminOperationsComponents(options: AdminOperationsOptions): ComlinoComponentDefinition[] {
  return [
    {
      id: 'admin.operations',
      provides: ['operations'],
      inject: ['database', 'tenants', 'api'],
      apply(ctx: Context) {
        const service = new AdminOperationsService({
          applicationId: options.applicationId,
          db: ctx.get('database') as DatabaseService,
          tenants: ctx.get('tenants') as TenantService
        })
        registerOperationsEndpoints(ctx.get('api') as ApiRegistry, service)
        return ctx.provide('operations', service)
      }
    }
  ]
}

/** Register `/api/operations/*` routes with system-scope resources. */
export function registerOperationsEndpoints(api: ApiRegistry, operations: AdminOperationsService): void {
  api.register({
    id: 'operations.tenants.list',
    method: 'GET',
    path: '/api/operations/tenants',
    access: { type: 'resource', resource: 'operations.tenant:list', scope: 'system' },
    audit: { action: 'operations.tenants.list', resource: 'operations.tenant:list' },
    handler: (request) => {
      const query = (request.query ?? {}) as Record<string, unknown>
      return operations.listTenants({ page: query.page as number, pageSize: query.pageSize as number, sort: query.sort as never })
    }
  })
  api.register({
    id: 'operations.tenants.read',
    method: 'GET',
    path: '/api/operations/tenants/:id',
    access: { type: 'resource', resource: 'operations.tenant:read', scope: 'system' },
    audit: { action: 'operations.tenants.read', resource: 'operations.tenant:read', targetId: 'params.id' },
    handler: (request) => operations.getTenant((request.params as { id: string }).id)
  })
  api.register({
    id: 'operations.tenants.disable',
    method: 'POST',
    path: '/api/operations/tenants/:id/disable',
    access: { type: 'resource', resource: 'operations.tenant:disable', scope: 'system' },
    audit: {
      action: 'operations.tenants.disable',
      resource: 'operations.tenant:disable',
      targetId: 'params.id',
      recordFailure: true,
      critical: true
    },
    handler: async (request) => {
      await operations.disableTenant((request.params as { id: string }).id, request.context.principal.id)
      return { disabled: true }
    }
  })
  api.register({
    id: 'operations.users.list',
    method: 'GET',
    path: '/api/operations/users',
    access: { type: 'resource', resource: 'operations.user:list', scope: 'system' },
    audit: { action: 'operations.users.list', resource: 'operations.user:list' },
    handler: (request) => {
      const query = (request.query ?? {}) as Record<string, unknown>
      return operations.listPortalUsers({
        page: query.page as number,
        pageSize: query.pageSize as number,
        sort: query.sort as never,
        status: query.status as string | undefined
      })
    }
  })
  api.register({
    id: 'operations.audit.list',
    method: 'GET',
    path: '/api/operations/audit',
    access: { type: 'resource', resource: 'operations.audit:list', scope: 'system' },
    audit: { action: 'operations.audit.list', resource: 'operations.audit:list' },
    handler: (request) => {
      const query = (request.query ?? {}) as Record<string, unknown>
      return operations.listPortalAudit({
        tenantId: query.tenantId as string | undefined,
        actorId: query.actorId as string | undefined,
        action: query.action as string | undefined,
        success: query.success === undefined ? undefined : query.success === 'true',
        query: { page: query.page as number, pageSize: query.pageSize as number, sort: query.sort as never }
      })
    }
  })
}

/**
 * Idempotent bootstrap helper: create the admin super role, grant every
 * Admin-realm resource, and bind the operator at system scope. Called by the
 * controlled bootstrap CLI/example, never automatically in production.
 */
export async function seedAdminSuperRole(
  ctx: Context,
  input: { userId: string; roleCode?: string }
): Promise<{ roleId: string; bindingId: string }> {
  const iam = ctx.get('iam') as IamService
  const contributions = ctx.get('contributions') as
    | { resources: Array<{ code: string; targets: string[] }> }
    | undefined
  if (!contributions) throw new Error('Admin bootstrap requires frozen contributions')
  const roleCode = input.roleCode ?? 'super-admin'
  const existing = (await iam.listRoles()).find((role) => role.code === roleCode)
  const roleId = existing?.id ?? (await iam.createRole({ code: roleCode, name: 'Super Admin', system: true })).id
  if (existing && existing.status !== 'ACTIVE') await iam.updateRole(roleId, { status: 'ACTIVE' })
  await iam.setGrants(
    roleId,
    contributions.resources
      .filter((resource) => resource.targets.includes('admin'))
      .map((resource) => ({ resourceKey: resource.code }))
  )
  const binding = await iam.createBinding({
    roleId,
    subjectType: 'user',
    subjectId: input.userId,
    scope: { type: 'system' }
  })
  return { roleId, bindingId: binding.id }
}
