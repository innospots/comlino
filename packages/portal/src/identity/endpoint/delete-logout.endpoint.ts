import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry } from '@comlino/service'
import {
  clearedCookies,
  resolveCookieNames,
  scopeCookies,
  type CookiePolicy
} from '@comlino/service/context'
import type { IdentityService } from '@comlino/console'
import { sessionTokenOf } from '../../request-context.js'

/**
 * One route: `identity.auth.logout`. Domain rules live in the service; this only
 * maps transport. The clearing cookies carry the same policy as the originals, or
 * a `Secure`/`SameSite` mismatch would leave the browser holding the value.
 */
export function registerDeleteLogoutEndpoint(
  api: ApiRegistry,
  identity: IdentityService,
  cookiePolicy: CookiePolicy = {}
): void {
  api.register({
    id: 'identity.auth.logout',
    method: 'POST',
    path: '/api/auth/logout',
    // Public and idempotent on purpose: an expired session must still be able to
    // clear its cookies. Revoking an unknown/expired token is a no-op, and the
    // response clears both cookies unconditionally.
    access: { type: 'public' },
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    responseMode: 'native',
    handler: async (request) => {
      const names = resolveCookieNames(cookiePolicy.names)
      const token = sessionTokenOf(request.headers, cookiePolicy.names)
      if (token) await identity.logout(token)
      return {
        statusCode: 200,
        headers: {
          // The selection is part of the session: leaving it behind would carry
          // one user's tenant into the next login on the same browser.
          'set-cookie': [
            ...clearedCookies([names.session, names.csrf], cookiePolicy),
            ...scopeCookies({ type: 'system' }, { ...cookiePolicy, maxAge: 0 })
          ]
        },
        body: { success: true, code: 'OK', data: { loggedOut: true }, requestId: request.requestId }
      }
    }
  })
}
