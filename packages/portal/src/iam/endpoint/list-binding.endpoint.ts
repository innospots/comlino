import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf, queryOf } from '../../request-context.js'

/** One route: `iam.bindings.list`. Domain rules live in the service; this only maps transport. */
export function registerListBindingEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.bindings.list',
    method: 'GET',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'iam.binding:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => iam.listBindings(queryOf(request).roleId as string | undefined, tenantOf(request.context))
  })
}
