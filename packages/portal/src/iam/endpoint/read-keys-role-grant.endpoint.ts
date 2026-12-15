import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.roles.grants.keys`. Domain rules live in the service; this only maps transport. */
export function registerReadKeysRoleGrantEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.grants.keys',
    method: 'GET',
    path: '/api/iam/roles/:id/grants/keys',
    access: { type: 'resource', resource: 'iam.role:read', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const grants = await iam.listGrants((request.params as { id: string }).id, tenantOf(request.context))
      return grants.filter((grant) => grant.effect === 'ALLOW').map((grant) => grant.resourceKey)
    }
  })
}
