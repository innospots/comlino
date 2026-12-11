import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'

/** One route: `tenant.tenants.disable`. Domain rules live in the service; this only maps transport. */
export function registerDisableTenantEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.tenants.disable',
    method: 'POST',
    path: '/api/tenants/:id/disable',
    access: { type: 'resource', resource: 'admin.tenant.tenant:disable', scope: 'system' },
    audit: { action: 'tenant.tenants.disable', resource: 'admin.tenant.tenant:disable', targetId: 'params.id' },
    handler: async (request) => {
      await tenants.disable((request.params as { id: string }).id, request.context.principal.id)
      return { disabled: true }
    }
  })
}
