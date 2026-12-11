import type { ApiRegistry } from '@comlino/service'
import type { PageQuery } from '@comlino/base'
import type { AdminOperationsService } from '../service/operations.service.js'

export function registerListUsersEndpoint(api: ApiRegistry, operations: AdminOperationsService): void {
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
        sort: query.sort as PageQuery['sort'],
        status: query.status as string | undefined
      })
    }
  })
}
