import type { ApiRegistry } from '@comlino/service'
import type { BindingInput, IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'
import { BINDING_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.bindings.create`. Domain rules live in the service; this only maps transport. */
export function registerCreateBindingEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.bindings.create',
    method: 'POST',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'admin.iam.binding:create', scope: 'system' },
    audit: { action: 'iam.bindings.create', resource: 'admin.iam.binding:create' },
    successStatus: 201,
    schema: { body: BINDING_SCHEMA },
    handler: (request) => iam.createBinding(request.body as BindingInput, tenantOf(request.context), request.context)
  })
}
