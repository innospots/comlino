import type { ApiRegistry } from '@comlino/service'
import type { RegistrationInput } from '@comlino/console'
import type { PortalRegistrationService } from '../service/portal-registration.service.js'
import { REGISTER_SCHEMA } from '../domain/request/identity.schema.js'

/**
 * One route: `identity.auth.register` — self-service sign-up.
 *
 * Self-registration is a Portal capability: an identity created this way owns a
 * personal tenant and a self-service profile.
 */
export function registerCreateRegistrationEndpoint(api: ApiRegistry, registration: PortalRegistrationService): void {
  api.register({
    id: 'identity.auth.register',
    method: 'POST',
    path: '/api/auth/register',
    summary: 'Register a self-service account',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: REGISTER_SCHEMA },
    successStatus: 201,
    handler: async (request) => registration.register(request.body as RegistrationInput & { code?: string })
  })
}
