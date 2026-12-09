import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '../service/iam.service.js'
import { tenantOf } from '../../shared/request-context.js'
import { BINDING_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.bindings.create`. Domain rules live in the service; this only maps transport. */
export function registerCreateBindingEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.bindings.create',
    method: 'POST',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'iam.binding:create', scope: 'tenant' },
    successStatus: 201,
    schema: { body: BINDING_SCHEMA },
    handler: (request) => iam.createBinding(request.body as never, tenantOf(request.context))
  })
}
