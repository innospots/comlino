import type { IamService } from '@comlino/console'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import type { CookiePolicy } from '@comlino/service/context'
import type { TenantService } from '@comlino/console'
import type { IdentityService } from '@comlino/console'
import { registerCreateRegistrationEndpoint } from './create-registration.endpoint.js'
import { registerCreateLoginEndpoint } from './create-login.endpoint.js'
import { registerDeleteLogoutEndpoint } from './delete-logout.endpoint.js'
import { registerReadProfileEndpoint } from './read-profile.endpoint.js'
import { registerListSessionEndpoint } from './list-session.endpoint.js'
import { registerRevokeSessionEndpoint } from './revoke-session.endpoint.js'
import { registerChangePasswordEndpoint } from './change-password.endpoint.js'
import { registerListUserEndpoint } from './list-user.endpoint.js'
import { registerReadUserEndpoint } from './read-user.endpoint.js'
import { registerSwitchScopeEndpoint } from './switch-scope.endpoint.js'

/** Registers every `identity` route. Components call only this aggregator. */
export function registerIdentityEndpoints(
  api: ApiRegistry,
  identity: IdentityService,
  options: {
    iam?: IamService
    /** Required by the scope-switch route, which validates the selection. */
    tenants?: TenantService
    db?: DatabaseService
    /** Cookie policy for every cookie this realm sets (session, CSRF, scope). */
    cookie?: CookiePolicy
  } = {}
): void {
  const iam = options.iam as IamService
  const cookiePolicy = options.cookie ?? {}
  registerCreateRegistrationEndpoint(api, identity)
  registerCreateLoginEndpoint(api, identity, cookiePolicy)
  registerDeleteLogoutEndpoint(api, identity, cookiePolicy)
  registerReadProfileEndpoint(api, identity, iam)
  registerListSessionEndpoint(api, identity)
  registerRevokeSessionEndpoint(api, identity)
  registerChangePasswordEndpoint(api, identity)
  registerListUserEndpoint(api, identity)
  registerReadUserEndpoint(api, identity)

  // The scope switch needs a database, the tenant service and the cookie policy;
  // a realm that assembles them without the others simply omits the route.
  if (options.tenants !== undefined && options.db !== undefined && options.cookie !== undefined) {
    registerSwitchScopeEndpoint(api, options.tenants, options.db, options.cookie)
  }
}
