import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '../service/tenant.service.js'
import { assertTenant } from '../../shared/request-context.js'

/** One route: `tenant.members.remove`. Domain rules live in the service; this only maps transport. */
export function registerRemoveMemberEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.members.remove',
    method: 'DELETE',
    path: '/api/tenants/:id/members/:userId',
    access: { type: 'resource', resource: 'tenant.membership:remove', scope: 'tenant' },
    handler: async (request) => {
      const params = request.params as { id: string; userId: string }
      await tenants.removeMember(assertTenant(request.context, params.id), params.userId, request.context.principal.id)
      return { removed: true }
    }
  })
}
