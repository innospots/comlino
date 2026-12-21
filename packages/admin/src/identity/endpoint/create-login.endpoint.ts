import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry } from '@comlino/service'
import { scopeCookies, sessionCookies, type CookiePolicy } from '@comlino/service/context'
import type { IdentityService } from '@comlino/console'
import { LOGIN_SCHEMA } from '../domain/request/identity.schema.js'

/**
 * One route: `identity.auth.login`. Domain rules live in the service; this only
 * maps transport.
 *
 * The cookie attributes come from `security.cookie`, so a production deployment
 * that requires `Secure` and `SameSite=Strict` actually gets it: these used to be
 * hard-coded to `SameSite=Lax` without `Secure`.
 */
export function registerCreateLoginEndpoint(
  api: ApiRegistry,
  identity: IdentityService,
  cookiePolicy: CookiePolicy = {}
): void {
  api.register({
    id: 'identity.auth.login',
    method: 'POST',
    path: '/api/auth/login',
    access: { type: 'public' },
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    schema: { body: LOGIN_SCHEMA },
    // Native mode so the session cookie can be set: the Pactor login block posts
    // the form and then reloads, expecting the browser to carry a session. The
    // body keeps Comlino's Result envelope shape while adding Set-Cookie.
    responseMode: 'native',
    handler: async (request) => {
      const body = request.body as { username: string; password: string }
      const result = await identity.login({
        ...body,
        ip: request.context.ip,
        userAgent: request.context.userAgent
      })
      const maxAge = Math.max(
        0,
        Math.floor((new Date(result.expiresAt).getTime() - Date.now()) / 1000)
      )
      return {
        statusCode: 200,
        headers: {
          // Cookies on purpose:
          // - the session token stays `httpOnly` so page scripts cannot read it;
          // - the CSRF token is deliberately readable by the page, because the
          //   client must echo it in `x-comlino-csrf` (double submit). A
          //   cross-site attacker can send the cookie but cannot read it;
          // - the selected scope is cleared, because it belonged to whoever was
          //   signed in before. A shared browser would otherwise hand the new
          //   user the *previous* user's tenant/workspace/project selection.
          'set-cookie': [
            ...sessionCookies({ token: result.token, csrfToken: result.csrfToken, maxAge }, cookiePolicy),
            ...scopeCookies({ type: 'system' }, { ...cookiePolicy, maxAge: 0 })
          ]
        },
        body: {
          success: true,
          code: 'OK',
          data: result,
          requestId: request.requestId
        }
      }
    }
  })
}
