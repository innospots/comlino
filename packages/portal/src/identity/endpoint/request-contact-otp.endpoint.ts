import type { ApiRegistry } from '@comlino/service'
import type { PortalContactBindingService } from '../service/portal-contact-binding.service.js'
import { CONTACT_OTP_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.contact.otp` — send a contact binding code. */
export function registerRequestContactOtpEndpoint(api: ApiRegistry, contactBinding: PortalContactBindingService): void {
  api.register({
    id: 'identity.auth.contact.otp',
    method: 'POST',
    path: '/api/auth/contact/otp',
    summary: 'Send contact binding verification code',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    schema: { body: CONTACT_OTP_SCHEMA },
    handler: async (request) =>
      contactBinding.sendCode(request.context.principal, request.body as { email?: string; phone?: string })
  })
}
