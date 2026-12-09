import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '../service/tenant.service.js'

/**
 * One route: `tenant.tenants.list.operator` — every tenant, for operators.
 *
 * The Admin realm authorizes at system scope, which contains `tenant`, so the
 * resource check happens in the guard before the handler runs. Mutually exclusive
 * with `tenant.tenants.list`: both declare the same path.
 */
export function registerListAsOperatorTenantEndpoint(
  api: ApiRegistry,
  tenants: TenantService,
  options: { listAllForOperator?: boolean } = {}
): void {
  if (options.listAllForOperator !== true) return
  api.register({
    id: 'tenant.tenants.list.operator',
    method: 'GET',
    path: '/api/tenants',
    access: { type: 'resource', resource: 'tenant.tenant:list', scope: 'tenant' },
    audit: { action: 'tenant.tenants.list', resource: 'tenant.tenant:list' },
    handler: () => tenants.list({ includeDisabled: true })
  })
}
