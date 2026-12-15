import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `iam.roles.options`. Domain rules live in the service; this only maps transport. */
export function registerOptionsRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.options',
    method: 'GET',
    path: '/api/iam/roles/options',
    access: { type: 'resource', resource: 'iam.role:read', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const roles = await iam.listRoles(tenantOf(request.context))
      return roles
        .filter((role) => role.status === 'ACTIVE')
        .map((role) => ({ label: role.name, value: role.id }))
    }
  })
}
