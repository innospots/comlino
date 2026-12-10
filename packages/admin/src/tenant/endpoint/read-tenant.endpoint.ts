import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'

/** One route: `tenant.tenants.read`. Domain rules live in the service; this only maps transport. */
export function registerReadTenantEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.tenants.read',
    method: 'GET',
    path: '/api/tenants/:id',
    access: { type: 'resource', resource: 'admin.tenant.tenant:read', scope: 'system' },
    handler: (request) => tenants.get((request.params as { id: string }).id)
  })
}
