import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry } from '@comlino/service'
import {
  clearedCookies,
  resolveCookieNames,
  scopeCookies,
  type CookiePolicy
} from '@comlino/service/context'
import type { IdentityService } from '@comlino/console'
import { PASSWORD_CHANGE_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.password.change`. Domain rules live in the service; this only maps transport. */
export function registerChangePasswordEndpoint(
  api: ApiRegistry,
  identity: IdentityService,
  cookiePolicy: CookiePolicy = {}
): void {
  api.register({
    id: 'identity.auth.password.change',
    method: 'POST',
    path: '/api/auth/password',
    summary: 'Change the current password',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    schema: { body: PASSWORD_CHANGE_SCHEMA },
    responseMode: 'native',
    handler: async (request) => {
      const body = request.body as { currentPassword: string; newPassword: string }
      await identity.changePassword(request.context.principal, body.currentPassword, body.newPassword)
      const names = resolveCookieNames(cookiePolicy.names)
      return {
        statusCode: 200,
        headers: {
          'set-cookie': [
            ...clearedCookies([names.session, names.csrf], cookiePolicy),
            ...scopeCookies({ type: 'system' }, { ...cookiePolicy, maxAge: 0 })
          ]
        },
        body: {
          success: true,
          code: 'OK',
          data: { changed: true },
          requestId: request.requestId
        }
      }
    }
  })
}
