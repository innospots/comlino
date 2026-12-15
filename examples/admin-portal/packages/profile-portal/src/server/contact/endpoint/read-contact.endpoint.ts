import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { CONTACT_API, CONTACT_READ } from '@example/profile-core/contract'
import { requireAuthorization } from '../../shared/request-authorization.js'
import { toContactVo } from '../mapper/contact.mapper.js'

export function registerReadContactEndpoint(
  api: ApiRegistry,
  services: ProfileServices
): void {
  api.register({
    id: 'example.profile.portal.contact.read',
    method: 'GET',
    summary: 'Read the current portal contact',
    tags: ['profile/contact'],
    path: CONTACT_API,
    access: { type: 'resource', resource: CONTACT_READ, scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const context = requireAuthorization(request)
      return toContactVo(await services.contact.get(context, context.principal.id))
    }
  })
}
