import type { ApiRegistry } from '@comlino/service'
import type { GrantInput, IamService } from '@comlino/console'
import { assertCanDelegate } from '@comlino/console'
import { tenantOf } from '../../request-context.js'
import { GRANTS_SCHEMA } from '../domain/request/iam.schema.js'

/** One route: `iam.roles.grants.set`. Domain rules live in the service; this only maps transport. */
export function registerSetRoleGrantEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.grants.set',
    method: 'PUT',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:grant', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    audit: { action: 'iam.roles.grants.set', resource: 'iam.role:grant', targetId: 'params.id' },
    schema: { body: GRANTS_SCHEMA },
    handler: async (request) => {
      const grants = (request.body as { grants: Array<{ resourceKey: string; fieldPolicy?: Record<string, 'read' | 'mask' | 'omit'> }> }).grants ?? []
      await assertCanDelegate(iam, request.context, grants)
      const delegableResources = await iam.effectiveResourceCodes(request.context.principal, request.context.scope)
      await iam.setGrants((request.params as { id: string }).id, grants as GrantInput[], tenantOf(request.context), { delegableResources })
      return { updated: true }
    }
  })
}
