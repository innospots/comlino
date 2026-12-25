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
import { registerResetUserPasswordEndpoint } from './reset-password.endpoint.js'
import { registerCreateUserEndpoint } from './create-user.endpoint.js'
import type { AdminUserService } from '../service/admin-user.service.js'
import type { AdminContactBindingService } from '../service/admin-contact-binding.service.js'
import type { AdminPasswordResetService } from '../service/admin-password-reset.service.js'
import { registerRequestContactOtpEndpoint } from './request-contact-otp.endpoint.js'
import { registerBindContactEndpoint } from './bind-contact.endpoint.js'
import { registerRequestPasswordResetEndpoint } from './request-password-reset.endpoint.js'
import { registerResetPasswordByCodeEndpoint } from './reset-password-by-code.endpoint.js'

/** Registers every `identity` route. Components call only this aggregator. */
export function registerIdentityEndpoints(
  api: ApiRegistry,
  identity: IdentityService,
  options: {
    iam?: IamService
    /** Orchestrates Admin user creation and role bindings. */
    adminUsers?: AdminUserService
    /** Cookie policy for every cookie this realm sets (session, CSRF, scope). */
    cookie?: CookiePolicy
    /** Admin contact binding service (adm_user). */
    contactBinding?: AdminContactBindingService
    /** Admin forgot-password service (adm_*). */
    passwordReset?: AdminPasswordResetService
  } = {}
): void {
  const iam = options.iam as IamService
  const adminUsers = options.adminUsers as AdminUserService
  const cookiePolicy = options.cookie ?? {}
  registerRefuseRegistrationEndpoint(api)
  registerCreateLoginEndpoint(api, identity, cookiePolicy)
  registerDeleteLogoutEndpoint(api, identity, cookiePolicy)
  registerReadProfileEndpoint(api, identity, iam)
  registerListSessionEndpoint(api, identity)
  registerRevokeSessionEndpoint(api, identity)
  registerChangePasswordEndpoint(api, identity, cookiePolicy)
  registerListUserEndpoint(api, identity)
  registerReadUserEndpoint(api, identity)
  registerDisableUserEndpoint(api, identity)
  registerResetUserPasswordEndpoint(api, identity)
  registerCreateUserEndpoint(api, adminUsers)
  const contactBinding = options.contactBinding as AdminContactBindingService
  const passwordReset = options.passwordReset as AdminPasswordResetService
  registerRequestContactOtpEndpoint(api, contactBinding)
  registerBindContactEndpoint(api, contactBinding)
  registerRequestPasswordResetEndpoint(api, passwordReset)
  registerResetPasswordByCodeEndpoint(api, passwordReset)
}
