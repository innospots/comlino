import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '../service/iam.service.js'
import { tenantOf } from '../../shared/request-context.js'

/** One route: `iam.roles.delete`. Domain rules live in the service; this only maps transport. */
export function registerDeleteRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.delete',
    method: 'DELETE',
    path: '/api/iam/roles/:id',
    access: { type: 'resource', resource: 'iam.role:delete', scope: 'tenant' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await iam.deleteRole(id, tenantOf(request.context))
      return { deleted: true }
    }
  })
}
