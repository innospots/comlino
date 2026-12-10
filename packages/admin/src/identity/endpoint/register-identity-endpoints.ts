import type { IamService } from '@comlino/console'
import type { ApiRegistry } from '@comlino/service'
import type { CookiePolicy } from '@comlino/service/context'
import type { IdentityService } from '@comlino/console'
import { registerRefuseRegistrationEndpoint } from './refuse-registration.endpoint.js'
import { registerCreateLoginEndpoint } from './create-login.endpoint.js'
import { registerDeleteLogoutEndpoint } from './delete-logout.endpoint.js'
import { registerReadProfileEndpoint } from './read-profile.endpoint.js'
import { registerListSessionEndpoint } from './list-session.endpoint.js'
import { registerRevokeSessionEndpoint } from './revoke-session.endpoint.js'
import { registerChangePasswordEndpoint } from './change-password.endpoint.js'
import { registerListUserEndpoint } from './list-user.endpoint.js'
import { registerReadUserEndpoint } from './read-user.endpoint.js'
import { registerDisableUserEndpoint } from './disable-user.endpoint.js'

/** Registers every `identity` route. Components call only this aggregator. */
export function registerIdentityEndpoints(
  api: ApiRegistry,
  identity: IdentityService,
  options: {
    iam?: IamService
    /** Cookie policy for every cookie this realm sets (session, CSRF, scope). */
    cookie?: CookiePolicy
  } = {}
): void {
  const iam = options.iam as IamService
  const cookiePolicy = options.cookie ?? {}
  registerRefuseRegistrationEndpoint(api)
  registerCreateLoginEndpoint(api, identity, cookiePolicy)
  registerDeleteLogoutEndpoint(api, identity, cookiePolicy)
  registerReadProfileEndpoint(api, identity, iam)
  registerListSessionEndpoint(api, identity)
  registerRevokeSessionEndpoint(api, identity)
  registerChangePasswordEndpoint(api, identity)
  registerListUserEndpoint(api, identity)
  registerReadUserEndpoint(api, identity)
  registerDisableUserEndpoint(api, identity)
}
