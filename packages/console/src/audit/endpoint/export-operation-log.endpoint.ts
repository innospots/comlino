import type { ApiRegistry } from '@comlino/service'
import { toCsv } from '@comlino/service/transfer'
import type { AuditService } from '../service/audit.service.js'
import { tenantOf } from '../../shared/request-context.js'

/** One route: `audit.operations.export`. Domain rules live in the service; this only maps transport. */
export function registerExportOperationLogEndpoint(api: ApiRegistry, audit: AuditService): void {
  api.register({
    id: 'audit.operations.export',
    method: 'GET',
    path: '/api/audit/operations/export',
    access: { type: 'resource', resource: 'audit.operation:export', scope: 'tenant' },
    responseMode: 'native',
    handler: async (request) => {
      const result = await audit.listOperations({
        tenantId: tenantOf(request.context),
        query: { page: 1, pageSize: 200, sort: [{ field: 'occurredAt', direction: 'desc' }] }
      })
      const csv = toCsv(
        result.items.map((item) => ({ ...item })),
        [
          { key: 'occurredAt', header: 'time' },
          { key: 'actorId', header: 'actor' },
          { key: 'action', header: 'action' },
          { key: 'resource', header: 'resource' },
          { key: 'targetId', header: 'target' },
          { key: 'resultCode', header: 'code' },
          { key: 'success', header: 'success' }
        ]
      )
      return { statusCode: 200, headers: { 'content-type': 'text/csv; charset=utf-8' }, body: csv }
    }
  })
}
