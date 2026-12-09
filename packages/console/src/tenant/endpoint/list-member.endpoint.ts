import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '../service/tenant.service.js'
import { assertTenant } from '../../shared/request-context.js'

/** One route: `tenant.members.list`. Domain rules live in the service; this only maps transport. */
export function registerListMemberEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.members.list',
    method: 'GET',
    path: '/api/tenants/:id/members',
    access: { type: 'resource', resource: 'tenant.membership:list', scope: 'tenant' },
    handler: (request) => tenants.memberships(assertTenant(request.context, (request.params as { id: string }).id))
  })
}
