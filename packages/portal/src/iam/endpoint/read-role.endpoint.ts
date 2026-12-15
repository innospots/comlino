import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.roles.read`. Domain rules live in the service; this only maps transport. */
export function registerReadRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.read',
    method: 'GET',
    path: '/api/iam/roles/:id',
    access: { type: 'resource', resource: 'iam.role:read', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => iam.getRole((request.params as { id: string }).id, tenantOf(request.context))
  })
}
