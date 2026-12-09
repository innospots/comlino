import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import { LOGIN_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.login`. Domain rules live in the service; this only maps transport. */
export function registerCreateLoginEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.login',
    method: 'POST',
    path: '/api/auth/login',
    access: { type: 'public' },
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
          // Two cookies on purpose:
          // - the session token stays `httpOnly` so page scripts cannot read it;
          // - the CSRF token is deliberately readable by the page, because the
          //   client must echo it in `x-comlino-csrf` (double submit). A
          //   cross-site attacker can send the cookie but cannot read it.
          'set-cookie': [
            `comlino_session=${result.token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`,
            `comlino_csrf=${result.csrfToken}; Path=/; Max-Age=${maxAge}; SameSite=Lax`
          ].join(', ')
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
