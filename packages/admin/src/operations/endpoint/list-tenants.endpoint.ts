import type { ApiRegistry } from '@comlino/service'
import type { PageQuery } from '@comlino/base'
import type { AdminOperationsService } from '../service/operations.service.js'

export function registerListTenantsEndpoint(api: ApiRegistry, operations: AdminOperationsService): void {
  api.register({
    id: 'operations.tenants.list',
    method: 'GET',
    path: '/api/operations/tenants',
    access: { type: 'resource', resource: 'operations.tenant:list', scope: 'system' },
    audit: { action: 'operations.tenants.list', resource: 'operations.tenant:list' },
    handler: (request) => {
      const query = (request.query ?? {}) as Record<string, unknown>
      return operations.listTenants({ page: query.page as number, pageSize: query.pageSize as number, sort: query.sort as PageQuery['sort'] })
    }
  })
}
