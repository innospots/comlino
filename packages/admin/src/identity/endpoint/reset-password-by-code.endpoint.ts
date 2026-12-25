import type { ApiRegistry } from '@comlino/service'
import type { AdminPasswordResetService } from '../service/admin-password-reset.service.js'
import { PASSWORD_RESET_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.password.reset` — confirm a password reset with a code. */
export function registerResetPasswordByCodeEndpoint(api: ApiRegistry, passwordReset: AdminPasswordResetService): void {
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
