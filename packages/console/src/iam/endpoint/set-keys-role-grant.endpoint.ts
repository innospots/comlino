import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '../service/iam.service.js'
import { assertCanDelegate } from '../manager/grant-delegation.manager.js'
import { tenantOf } from '../../shared/request-context.js'
import { GRANT_KEYS_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.roles.grants.setKeys`. Domain rules live in the service; this only maps transport. */
export function registerSetKeysRoleGrantEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.grants.setKeys',
    method: 'PUT',
    path: '/api/iam/roles/:id/grants/keys',
    access: { type: 'resource', resource: 'iam.role:grant', scope: 'tenant' },
    schema: { body: GRANT_KEYS_SCHEMA },
    handler: async (request) => {
      const body = request.body as { resourceKeys: string[] }
      await assertCanDelegate(iam, request.context, body.resourceKeys)
      await iam.setGrants(
        (request.params as { id: string }).id,
        body.resourceKeys.map((resourceKey) => ({ resourceKey })),
        tenantOf(request.context)
      )
      return { updated: true }
    }
  })
}
