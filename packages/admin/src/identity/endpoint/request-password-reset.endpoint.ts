import type { ApiRegistry } from '@comlino/service'
import type { AdminPasswordResetService } from '../service/admin-password-reset.service.js'
import { PASSWORD_FORGOT_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.password.forgot` — request a reset code. */
export function registerRequestPasswordResetEndpoint(api: ApiRegistry, passwordReset: AdminPasswordResetService): void {
  api.register({
    id: 'identity.auth.password.forgot',
    method: 'POST',
    path: '/api/auth/password/forgot',
    summary: 'Request password reset code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: PASSWORD_FORGOT_SCHEMA },
    handler: async (request) => {
      const body = request.body as { email?: string; phone?: string }
      await passwordReset.requestReset({ ...body, ip: request.context.ip, userAgent: request.context.userAgent })
      return { accepted: true }
    }
  })
}
