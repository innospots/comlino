import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.roles.grants.list`. Domain rules live in the service; this only maps transport. */
export function registerListRoleGrantEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.grants.list',
    method: 'GET',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:read', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => iam.listGrants((request.params as { id: string }).id, tenantOf(request.context))
  })
}
