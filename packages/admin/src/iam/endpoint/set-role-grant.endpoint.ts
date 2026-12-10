import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { assertCanDelegate } from '@comlino/console'
import { tenantOf } from '../../request-context.js'
import { GRANTS_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.roles.grants.set`. Domain rules live in the service; this only maps transport. */
export function registerSetRoleGrantEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.grants.set',
    method: 'PUT',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'admin.iam.role:grant', scope: 'system' },
    schema: { body: GRANTS_SCHEMA },
    handler: async (request) => {
      const grants = (request.body as { grants: Array<{ resourceKey: string }> }).grants ?? []
      await assertCanDelegate(iam, request.context, grants.map((grant) => grant.resourceKey))
      await iam.setGrants((request.params as { id: string }).id, grants as never, tenantOf(request.context))
      return { updated: true }
    }
  })
}
