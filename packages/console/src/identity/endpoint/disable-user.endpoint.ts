import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import { tenantOf } from '../../shared/request-context.js'

/** One route: `iam.users.disable`. Domain rules live in the service; this only maps transport. */
export function registerDisableUserEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'iam.users.disable',
    method: 'POST',
    path: '/api/iam/users/:id/disable',
    access: { type: 'resource', resource: 'iam.user:disable', scope: 'tenant' },
    handler: async (request) => {
      await identity.disableUser(
        request.context.principal,
        (request.params as { id: string }).id,
        tenantOf(request.context)
      )
      return { disabled: true }
    }
  })
}
