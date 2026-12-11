import type { ApiRegistry } from '@comlino/service'
import type { IdentityService, RegistrationInput } from '@comlino/console'
import { REGISTER_SCHEMA } from '../domain/request/identity.schema.js'

/**
 * One route: `identity.auth.register` — self-service sign-up.
 *
 * Self-registration is a Portal capability: an identity created this way owns a
 * personal tenant and a self-service profile.
 */
export function registerCreateRegistrationEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.register',
    method: 'POST',
    path: '/api/auth/register',
    access: { type: 'public' },
    schema: { body: REGISTER_SCHEMA },
    successStatus: 201,
    handler: async (request) => identity.register(request.body as RegistrationInput)
  })
}
