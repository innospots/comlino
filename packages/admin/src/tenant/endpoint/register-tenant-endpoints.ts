import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'
import { registerListAsOperatorTenantEndpoint } from './list-as-operator-tenant.endpoint.js'
import { registerReadTenantEndpoint } from './read-tenant.endpoint.js'
import { registerDisableTenantEndpoint } from './disable-tenant.endpoint.js'
import { registerListMemberEndpoint } from './list-member.endpoint.js'

/** Registers every `tenant` route. Components call only this aggregator. */
export function registerTenantEndpoints(
  api: ApiRegistry,
  tenants: TenantService
): void {
  registerListAsOperatorTenantEndpoint(api, tenants)
  registerReadTenantEndpoint(api, tenants)
  registerDisableTenantEndpoint(api, tenants)
  registerListMemberEndpoint(api, tenants)
}
