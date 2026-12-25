import type { ApiRegistry } from '@comlino/service'
import type { PortalContactBindingService } from '../service/portal-contact-binding.service.js'
import { CONTACT_BIND_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.contact.bind` — verify and bind an email or phone. */
export function registerBindContactEndpoint(api: ApiRegistry, contactBinding: PortalContactBindingService): void {
  api.register({
    id: 'identity.auth.contact.bind',
    method: 'POST',
    path: '/api/auth/contact/bind',
    summary: 'Verify and bind email or phone',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    schema: { body: CONTACT_BIND_SCHEMA },
    handler: async (request) =>
      contactBinding.bind(request.context.principal, request.body as { email?: string; phone?: string; code?: string })
  })
}
