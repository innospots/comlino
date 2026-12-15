import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'
import { assertTenant } from '../../request-context.js'
import { TENANT_TRANSFER_SCHEMA } from '../domain/request/tenant.schema.js'

/** One route: `tenant.tenants.transfer`. Domain rules live in the service; this only maps transport. */
export function registerTransferTenantEndpoint(api: ApiRegistry, tenants: TenantService): void {
  api.register({
    id: 'tenant.tenants.transfer',
    method: 'POST',
    path: '/api/tenants/:id/owner',
    access: { type: 'resource', resource: 'tenant.tenant:transfer', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    audit: { action: 'tenant.tenants.transfer', resource: 'tenant.tenant:transfer', targetId: 'params.id' },
    schema: { body: TENANT_TRANSFER_SCHEMA },
    handler: async (request) => {
      const body = request.body as { userId: string }
      await tenants.transferOwner(
        assertTenant(request.context, (request.params as { id: string }).id),
        body.userId,
        request.context.principal.id
      )
      return { transferred: true }
    }
  })
}
