import type { ApiRegistry } from '@comlino/service'
import type { AdminOperationsService } from '../service/operations.service.js'
import { registerListTenantsEndpoint } from './list-tenants.endpoint.js'
import { registerReadTenantEndpoint } from './read-tenant.endpoint.js'
import { registerDisableTenantEndpoint } from './disable-tenant.endpoint.js'
import { registerListUsersEndpoint } from './list-users.endpoint.js'
import { registerListAuditEndpoint } from './list-audit.endpoint.js'

/** Register `/api/operations/*` routes with system-scope resources. */
export function registerOperationsEndpoints(api: ApiRegistry, operations: AdminOperationsService): void {
  registerListTenantsEndpoint(api, operations)
  registerReadTenantEndpoint(api, operations)
  registerDisableTenantEndpoint(api, operations)
  registerListUsersEndpoint(api, operations)
  registerListAuditEndpoint(api, operations)
}
