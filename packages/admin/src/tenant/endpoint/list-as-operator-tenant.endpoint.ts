import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'

/**
 * One route: `tenant.tenants.list.operator` — every tenant, for operators.
 *
 * The Admin realm authorizes at system scope, which contains `tenant`, so the
 * resource check happens in the guard before the handler runs. Mutually exclusive
 * with `tenant.tenants.list`: both declare the same path.
 */
export function registerListAsOperatorTenantEndpoint(
  api: ApiRegistry,
  tenants: TenantService
): void {
  api.register({
    id: 'tenant.tenants.list.operator',
    method: 'GET',
    path: '/api/tenants',
    access: { type: 'resource', resource: 'admin.tenant.tenant:list', scope: 'system' },
    audit: { action: 'tenant.tenants.list', resource: 'admin.tenant.tenant:list' },
    handler: () => tenants.list({ includeDisabled: true })
  })
}
