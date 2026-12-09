import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '../service/iam.service.js'
import { assertCanDelegate } from '../manager/grant-delegation.manager.js'
import { tenantOf } from '../../shared/request-context.js'
import { GRANTS_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.roles.grants.set`. Domain rules live in the service; this only maps transport. */
export function registerSetRoleGrantEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.grants.set',
    method: 'PUT',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:grant', scope: 'tenant' },
    schema: { body: GRANTS_SCHEMA },
    handler: async (request) => {
      const grants = (request.body as { grants: Array<{ resourceKey: string }> }).grants ?? []
      await assertCanDelegate(iam, request.context, grants.map((grant) => grant.resourceKey))
      await iam.setGrants((request.params as { id: string }).id, grants as never, tenantOf(request.context))
      return { updated: true }
    }
  })
}
