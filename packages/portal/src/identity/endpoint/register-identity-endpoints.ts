import type { IamService } from '@comlino/console'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import type { CookiePolicy } from '@comlino/service/context'
import type { TenantService } from '@comlino/console'
import type { IdentityService } from '@comlino/console'
import type { PortalContactBindingService } from '../service/portal-contact-binding.service.js'
import type { PortalPasswordResetService } from '../service/portal-password-reset.service.js'
import type { PortalRegistrationService } from '../service/portal-registration.service.js'
import { registerBindContactEndpoint } from './bind-contact.endpoint.js'
import { registerCreateRegistrationEndpoint } from './create-registration.endpoint.js'
import { registerCreateLoginEndpoint } from './create-login.endpoint.js'
import { registerDeleteLogoutEndpoint } from './delete-logout.endpoint.js'
import { registerReadProfileEndpoint } from './read-profile.endpoint.js'
import { registerListSessionEndpoint } from './list-session.endpoint.js'
import { registerRevokeSessionEndpoint } from './revoke-session.endpoint.js'
import { registerChangePasswordEndpoint } from './change-password.endpoint.js'
import { registerListUserEndpoint } from './list-user.endpoint.js'
import { registerReadUserEndpoint } from './read-user.endpoint.js'
import { registerRequestContactOtpEndpoint } from './request-contact-otp.endpoint.js'
import { registerRequestPasswordResetEndpoint } from './request-password-reset.endpoint.js'
import { registerRequestRegistrationOtpEndpoint } from './request-registration-otp.endpoint.js'
import { registerResetPasswordByCodeEndpoint } from './reset-password-by-code.endpoint.js'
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
    registration?: PortalRegistrationService
    contactBinding?: PortalContactBindingService
    passwordReset?: PortalPasswordResetService
  } = {}
): void {
  const iam = options.iam as IamService
  const registration = options.registration as PortalRegistrationService
  const contactBinding = options.contactBinding as PortalContactBindingService
  const passwordReset = options.passwordReset as PortalPasswordResetService
  const cookiePolicy = options.cookie ?? {}
  registerRequestRegistrationOtpEndpoint(api, registration)
  registerCreateRegistrationEndpoint(api, registration)
  registerCreateLoginEndpoint(api, identity, cookiePolicy)
  registerDeleteLogoutEndpoint(api, identity, cookiePolicy)
  registerReadProfileEndpoint(api, identity, iam)
  registerListSessionEndpoint(api, identity)
  registerRevokeSessionEndpoint(api, identity)
  registerChangePasswordEndpoint(api, identity, cookiePolicy)
  registerListUserEndpoint(api, identity)
  registerReadUserEndpoint(api, identity)
  registerRequestContactOtpEndpoint(api, contactBinding)
  registerBindContactEndpoint(api, contactBinding)
  registerRequestPasswordResetEndpoint(api, passwordReset)
  registerResetPasswordByCodeEndpoint(api, passwordReset)

  // The scope switch needs a server-side session to persist the selection; a
  // realm that assembles identity without a cookie policy simply omits the route.
  if (options.cookie !== undefined) {
    registerSwitchScopeEndpoint(api, identity, options.cookie)
  }
}
