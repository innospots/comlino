import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'
import { ROLE_CREATE_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.roles.create`. Domain rules live in the service; this only maps transport. */
export function registerCreateRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.create',
    method: 'POST',
    path: '/api/iam/roles',
    access: { type: 'resource', resource: 'iam.role:create', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    audit: { action: 'iam.roles.create', resource: 'iam.role:create' },
    successStatus: 201,
    schema: { body: ROLE_CREATE_SCHEMA },
    handler: (request) =>
      iam.createRole({ ...(request.body as { code: string; name: string; description?: string }), tenantId: tenantOf(request.context) })
  })
}
