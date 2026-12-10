import type { ApiRegistry } from '@comlino/service'
import type { AdminOperationsService } from '../service/operations.service.js'

export function registerDisableTenantEndpoint(api: ApiRegistry, operations: AdminOperationsService): void {
  api.register({
    id: 'operations.tenants.disable',
    method: 'POST',
    path: '/api/operations/tenants/:id/disable',
    access: { type: 'resource', resource: 'operations.tenant:disable', scope: 'system' },
    audit: {
      action: 'operations.tenants.disable',
      resource: 'operations.tenant:disable',
      targetId: 'params.id',
      recordFailure: true,
      critical: true
    },
    handler: async (request) => {
      await operations.disableTenant((request.params as { id: string }).id, request.context.principal.id)
      return { disabled: true }
    }
  })
}
