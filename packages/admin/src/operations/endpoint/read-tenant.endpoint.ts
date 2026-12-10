import type { ApiRegistry } from '@comlino/service'
import type { AdminOperationsService } from '../service/operations.service.js'

export function registerReadTenantEndpoint(api: ApiRegistry, operations: AdminOperationsService): void {
  api.register({
    id: 'operations.tenants.read',
    method: 'GET',
    path: '/api/operations/tenants/:id',
    access: { type: 'resource', resource: 'operations.tenant:read', scope: 'system' },
    audit: { action: 'operations.tenants.read', resource: 'operations.tenant:read', targetId: 'params.id' },
    handler: (request) => operations.getTenant((request.params as { id: string }).id)
  })
}
