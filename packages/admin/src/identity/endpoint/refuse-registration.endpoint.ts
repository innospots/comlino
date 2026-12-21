import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry } from '@comlino/service'
import { AuthorizationError } from '@comlino/base'
import { REGISTER_SCHEMA } from '../domain/request/identity.schema.js'

/**
 * One route: `identity.auth.register` — the realm that disables sign-up.
 *
 * Kept on the same path as {@link registerCreateRegistrationEndpoint} so a client
 * gets an explicit refusal instead of a confusing 404. The two are mutually
 * exclusive: only one is registered per realm.
 */
export function registerRefuseRegistrationEndpoint(api: ApiRegistry): void {
  api.register({
    id: 'identity.auth.register',
    method: 'POST',
    path: '/api/auth/register',
    access: { type: 'authenticated' },
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    schema: { body: REGISTER_SCHEMA },
    handler: () => {
      throw new AuthorizationError(undefined, { reason: 'self-registration is disabled in this realm' })
    }
  })
}
