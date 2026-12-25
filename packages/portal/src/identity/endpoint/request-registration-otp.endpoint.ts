import type { ApiRegistry } from '@comlino/service'
import type { PortalRegistrationService } from '../service/portal-registration.service.js'
import { CONTACT_OTP_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.register.otp` — send a registration verification code. */
export function registerRequestRegistrationOtpEndpoint(api: ApiRegistry, registration: PortalRegistrationService): void {
  api.register({
    id: 'identity.auth.register.otp',
    method: 'POST',
    path: '/api/auth/register/otp',
    summary: 'Send registration verification code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: CONTACT_OTP_SCHEMA },
    handler: async (request) => registration.requestOtp(request.body as { email?: string; phone?: string })
  })
}
