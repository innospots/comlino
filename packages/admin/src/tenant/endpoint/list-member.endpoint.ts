import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'

/** One route: `tenant.members.list`. Domain rules live in the service; this only maps transport. */
export function registerListMemberEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.members.list',
    method: 'GET',
    path: '/api/tenants/:id/members',
    access: { type: 'resource', resource: 'admin.tenant.membership:list', scope: 'system' },
    handler: (request) => tenants.memberships((request.params as { id: string }).id)
  })
}
