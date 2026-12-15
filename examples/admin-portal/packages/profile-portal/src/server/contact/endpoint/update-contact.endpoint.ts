import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { CONTACT_API, CONTACT_UPDATE } from '@example/profile-core/contract'
import { requireAuthorization } from '../../shared/request-authorization.js'
import { toContactVo } from '../mapper/contact.mapper.js'
import type { ContactUpdateRequest } from '../domain/request/contact-update.request.js'
import { CONTACT_UPDATE_SCHEMA } from '../domain/request/contact-update.schema.js'

export function registerUpdateContactEndpoint(
  api: ApiRegistry,
  services: ProfileServices
): void {
  api.register({
    id: 'example.profile.portal.contact.update',
    method: 'PUT',
    summary: 'Update the current portal contact',
    tags: ['profile/contact'],
    path: CONTACT_API,
    access: { type: 'resource', resource: CONTACT_UPDATE, scope: 'tenant' },
    dataScope: { require: 'tenant' },
    schema: { body: CONTACT_UPDATE_SCHEMA },
    audit: { action: 'example.profile.contact.update', resource: CONTACT_UPDATE },
    handler: async (request) => {
      const context = requireAuthorization(request)
      return toContactVo(
        await services.contact.update(context, context.principal.id, request.body as ContactUpdateRequest)
      )
    }
  })
}
