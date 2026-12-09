import type { IamService } from '../../iam/service/iam.service.js'
import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import { registerCreateRegistrationEndpoint } from './create-registration.endpoint.js'
import { registerRefuseRegistrationEndpoint } from './refuse-registration.endpoint.js'
import { registerCreateLoginEndpoint } from './create-login.endpoint.js'
import { registerDeleteLogoutEndpoint } from './delete-logout.endpoint.js'
import { registerReadProfileEndpoint } from './read-profile.endpoint.js'
import { registerListSessionEndpoint } from './list-session.endpoint.js'
import { registerRevokeSessionEndpoint } from './revoke-session.endpoint.js'
import { registerChangePasswordEndpoint } from './change-password.endpoint.js'
import { registerCreateApiKeyEndpoint } from './create-api-key.endpoint.js'
import { registerRevokeApiKeyEndpoint } from './revoke-api-key.endpoint.js'
import { registerListUserEndpoint } from './list-user.endpoint.js'
import { registerReadUserEndpoint } from './read-user.endpoint.js'
import { registerDisableUserEndpoint } from './disable-user.endpoint.js'

/** Registers every `identity` route. Components call only this aggregator. */
export function registerIdentityEndpoints(
  api: ApiRegistry,
  identity: IdentityService,
  options: { allowRegister?: boolean; iam?: IamService } = {}
): void {
  const iam = options.iam as IamService
  // Only one registration route may exist per realm: they share the same path.
  if (options.allowRegister === false) {
    registerRefuseRegistrationEndpoint(api)
  } else {
    registerCreateRegistrationEndpoint(api, identity)
  }
  registerCreateLoginEndpoint(api, identity)
  registerDeleteLogoutEndpoint(api, identity)
  registerReadProfileEndpoint(api, identity, iam)
  registerListSessionEndpoint(api, identity)
  registerRevokeSessionEndpoint(api, identity)
  registerChangePasswordEndpoint(api, identity)
  registerCreateApiKeyEndpoint(api, identity)
  registerRevokeApiKeyEndpoint(api, identity)
  registerListUserEndpoint(api, identity)
  registerReadUserEndpoint(api, identity)
  registerDisableUserEndpoint(api, identity)
}
