import type { SecurityService } from '@comlino/core/security'
import type { ApiRegistry } from '@comlino/service'
import type { TenantService } from '@comlino/console'
import { registerListTenantEndpoint } from './list-tenant.endpoint.js'
import { registerCreateTenantEndpoint } from './create-tenant.endpoint.js'
import { registerReadTenantEndpoint } from './read-tenant.endpoint.js'
import { registerTransferTenantEndpoint } from './transfer-tenant.endpoint.js'
import { registerListMemberEndpoint } from './list-member.endpoint.js'
import { registerInviteMemberEndpoint } from './invite-member.endpoint.js'
import { registerAcceptInvitationEndpoint } from './accept-invitation.endpoint.js'
import { registerRemoveMemberEndpoint } from './remove-member.endpoint.js'

/** Registers every `tenant` route. Components call only this aggregator. */
export function registerTenantEndpoints(
  api: ApiRegistry,
  tenants: TenantService,
  security: SecurityService,
  options: { allowCreate?: boolean } = {}
): void {
  registerListTenantEndpoint(api, tenants)
  registerCreateTenantEndpoint(api, tenants, options)
  registerReadTenantEndpoint(api, tenants)
  registerTransferTenantEndpoint(api, tenants)
  registerListMemberEndpoint(api, tenants)
  registerInviteMemberEndpoint(api, tenants, security)
  registerAcceptInvitationEndpoint(api, tenants, security)
  registerRemoveMemberEndpoint(api, tenants)
}
