import type { ApiRegistry } from '@comlino/service'
import type { PortalPasswordResetService } from '../service/portal-password-reset.service.js'
import { PASSWORD_RESET_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.password.reset` — reset a password with a code. */
export function registerResetPasswordByCodeEndpoint(api: ApiRegistry, passwordReset: PortalPasswordResetService): void {
  api.register({
    id: 'identity.auth.password.reset',
    method: 'POST',
    path: '/api/auth/password/reset',
    summary: 'Reset password with email or sms code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: PASSWORD_RESET_SCHEMA },
    handler: async (request) => {
      const body = request.body as { email?: string; phone?: string; code: string; newPassword: string }
      await passwordReset.resetPassword(body)
      return { reset: true }
    }
  })
}
