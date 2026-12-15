import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.bindings.revoke`. Domain rules live in the service; this only maps transport. */
export function registerRevokeBindingEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.bindings.revoke',
    method: 'DELETE',
    path: '/api/iam/bindings/:id',
    access: { type: 'resource', resource: 'iam.binding:revoke', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    audit: { action: 'iam.bindings.revoke', resource: 'iam.binding:revoke', targetId: 'params.id' },
    handler: async (request) => {
      await iam.revokeBinding((request.params as { id: string }).id, tenantOf(request.context))
      return { revoked: true }
    }
  })
}
