import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf, queryOf } from '../../request-context.js'

/** One route: `iam.roles.list`. Domain rules live in the service; this only maps transport. */
export function registerListRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.list',
    method: 'GET',
    path: '/api/iam/roles',
    access: { type: 'resource', resource: 'iam.role:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => {
      const query = queryOf(request)
      return iam.listRoles(tenantOf(request.context) ?? query.tenantId as string | undefined, {
        ...(query.input !== undefined ? { input: String(query.input) } : {}),
        ...(query.status !== undefined ? { status: String(query.status) } : {})
      })
    }
  })
}
