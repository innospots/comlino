import type { ApiRegistry } from '@comlino/service'
import { AuthorizationError, scopeFromDataScope } from '@comlino/base'
import { scopeCookies, type CookiePolicy } from '@comlino/service/context'
import type { IdentityService } from '@comlino/console'
import { SWITCH_SCOPE_SCHEMA } from '../domain/request/identity.schema.js'
import { switchScope } from '../handler/switch-scope.handler.js'

/**
 * One route: `identity.auth.scope` — switch the active tenant/workspace/project.
 *
 * A switch updates two places that must agree: the server-side session row (the
 * authority) and the browser cookies (a mirror for display and legacy callers).
 * Ownership is checked by the shared ScopeAccessHandler before either is written;
 * a rejected selection leaves both untouched.
 */
export function registerSwitchScopeEndpoint(
  api: ApiRegistry,
  identity: IdentityService,
  cookie: CookiePolicy
): void {
  api.register({
    id: 'identity.auth.scope',
    method: 'POST',
    path: '/api/auth/scope',
    // Only a signed-in caller has a scope to switch.
    access: { type: 'authenticated' },
    schema: { body: SWITCH_SCOPE_SCHEMA },
    responseMode: 'native',
    handler: async (request) => {
      const body = request.body as { tenantId: string; workspaceId?: string; projectId?: string }
      const sessionId = request.session?.id
      if (!sessionId) throw new AuthorizationError()
      const { scope, version } = await switchScope(identity, {
        principal: request.context.principal,
        sessionId,
        target: body
      })
      return {
        statusCode: 200,
        headers: {
          // One header entry per cookie: folding them into a comma-separated
          // value is not legal for `set-cookie`.
          'set-cookie': scopeCookies(scopeFromDataScope(scope), cookie)
        },
        body: {
          success: true,
          code: 'OK',
          data: { scope: scopeFromDataScope(scope), dataScope: scope, scopeVersion: version },
          requestId: request.requestId
        }
      }
    }
  })
}
