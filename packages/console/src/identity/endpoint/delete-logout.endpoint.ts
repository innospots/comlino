import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import { sessionTokenOf } from '../../shared/request-context.js'

/** One route: `identity.auth.logout`. Domain rules live in the service; this only maps transport. */
export function registerDeleteLogoutEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.logout',
    method: 'POST',
    path: '/api/auth/logout',
    // Public and idempotent on purpose: an expired session must still be able to
    // clear its cookies. Revoking an unknown/expired token is a no-op, and the
    // response clears both cookies unconditionally.
    access: { type: 'public' },
    responseMode: 'native',
    handler: async (request) => {
      const token = sessionTokenOf(request.headers)
      if (token) await identity.logout(token)
      const cleared = 'Path=/; Max-Age=0; SameSite=Lax'
      return {
        statusCode: 200,
        headers: { 'set-cookie': [`comlino_session=; ${cleared}`, `comlino_csrf=; ${cleared}`].join(', ') },
        body: { success: true, code: 'OK', data: { loggedOut: true }, requestId: request.requestId }
      }
    }
  })
}
