import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'
import { assertTenant } from '../../request-context.js'

/** One route: `tenant.tenants.read`. Domain rules live in the service; this only maps transport. */
export function registerReadTenantEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.tenants.read',
    method: 'GET',
    path: '/api/tenants/:id',
    access: { type: 'resource', resource: 'tenant.tenant:read', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => tenants.get(assertTenant(request.context, (request.params as { id: string }).id))
  })
}
