import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.users.list`. Domain rules live in the service; this only maps transport. */
export function registerListUserEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'iam.users.list',
    method: 'GET',
    path: '/api/iam/users',
    access: { type: 'resource', resource: 'admin.iam.user:list', scope: 'system' },
    handler: (request) => identity.listUsers(tenantOf(request.context))
  })
}
