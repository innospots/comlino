import type { ApiRegistry } from '@comlino/service'
import type { IamService, RoleUpdateInput } from '@comlino/console'
import { tenantOf } from '../../request-context.js'
import { ROLE_UPDATE_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.roles.update`. Domain rules live in the service; this only maps transport. */
export function registerUpdateRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.update',
    method: 'PATCH',
    path: '/api/iam/roles/:id',
    access: { type: 'resource', resource: 'iam.role:update', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    audit: { action: 'iam.roles.update', resource: 'iam.role:update', targetId: 'params.id' },
    schema: { body: ROLE_UPDATE_SCHEMA },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await iam.updateRole(id, request.body as RoleUpdateInput, tenantOf(request.context))
      return { updated: true }
    }
  })
}
