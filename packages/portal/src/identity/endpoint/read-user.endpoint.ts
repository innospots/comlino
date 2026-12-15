import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.users.read`. Domain rules live in the service; this only maps transport. */
export function registerReadUserEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'iam.users.read',
    method: 'GET',
    path: '/api/iam/users/:id',
    access: { type: 'resource', resource: 'iam.user:read', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) =>
      identity.getUser((request.params as { id: string }).id, tenantOf(request.context))
  })
}
