import type { ApiRegistry } from '@comlino/service'
import type { AuditService } from '@comlino/console'
import { queryOf } from '../../request-context.js'

/** One route: `audit.logins.list`. Domain rules live in the service; this only maps transport. */
export function registerListLoginLogEndpoint(api: ApiRegistry, audit: AuditService): void {
  api.register({
    id: 'audit.logins.list',
    method: 'GET',
    path: '/api/audit/logins',
    access: { type: 'resource', resource: 'admin.audit.login:list', scope: 'system' },
    handler: (request) => {
      const query = queryOf(request)
      return audit.listLogins({
        userId: query.userId as string | undefined,
        success: query.success === undefined ? undefined : query.success === 'true' || query.success === true,
        query: { page: query.page as number, pageSize: query.pageSize as number }
      })
    }
  })
}
