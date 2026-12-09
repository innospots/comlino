import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '../service/tenant.service.js'
import { assertTenant } from '../../shared/request-context.js'

/** One route: `tenant.tenants.disable`. Domain rules live in the service; this only maps transport. */
export function registerDisableTenantEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.tenants.disable',
    method: 'POST',
    path: '/api/tenants/:id/disable',
    access: { type: 'resource', resource: 'tenant.tenant:disable', scope: 'tenant' },
    handler: async (request) => {
      await tenants.disable(assertTenant(request.context, (request.params as { id: string }).id), request.context.principal.id)
      return { disabled: true }
    }
  })
}
