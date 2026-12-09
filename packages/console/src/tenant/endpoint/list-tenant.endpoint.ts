import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '../service/tenant.service.js'

/**
 * One route: `tenant.tenants.list` — self-scoped tenant discovery.
 *
 * Users only receive their own memberships, so a tenant selector cannot be
 * required before the first tenant is known. The Admin realm has no per-user
 * membership to show and registers `tenant.tenants.list.operator` instead; the
 * two are mutually exclusive because they share the same path.
 */
export function registerListTenantEndpoint(
  api: ApiRegistry,
  tenants: TenantService,
  options: { listAllForOperator?: boolean } = {}
): void {
  if (options.listAllForOperator === true) return
  api.register({
    id: 'tenant.tenants.list',
    method: 'GET',
    path: '/api/tenants',
    access: { type: 'authenticated' },
    handler: (request) =>
      request.context.principal.kind === 'user'
        ? tenants.listForUser(request.context.principal.id)
        : tenants.list({ includeDisabled: true })
  })
}
