import type { ApiRegistry } from '@comlino/service'
import type { PageQuery } from '@comlino/base'
import type { AdminOperationsService } from '../service/operations.service.js'

export function registerListAuditEndpoint(api: ApiRegistry, operations: AdminOperationsService): void {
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
        query: { page: query.page as number, pageSize: query.pageSize as number, sort: query.sort as PageQuery['sort'] }
      })
    }
  })
}
