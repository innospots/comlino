import type { ApiRegistry } from '@comlino/service'
import type { PageQuery } from '@comlino/base'
import { NotFoundError } from '@comlino/base'
import type { AuditService } from '@comlino/console'
import { tenantOf, queryOf } from '../../request-context.js'

/** One route: `audit.operations.list`. Domain rules live in the service; this only maps transport. */
export function registerListOperationLogEndpoint(api: ApiRegistry, audit: AuditService): void {
  api.register({
    id: 'audit.operations.list',
    method: 'GET',
    path: '/api/audit/operations',
    access: { type: 'resource', resource: 'audit.operation:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => {
      const query = queryOf(request)
      const selected = tenantOf(request.context)
      const requested = query.tenantId as string | undefined
      if (selected && requested && selected !== requested) throw new NotFoundError()
      return audit.listOperations({
        tenantId: selected ?? requested,
        actorId: query.actorId as string | undefined,
        action: query.action as string | undefined,
        success: query.success === undefined ? undefined : query.success === 'true' || query.success === true,
        query: { page: query.page as number, pageSize: query.pageSize as number, sort: query.sort as PageQuery['sort'] }
      })
    }
  })
}
