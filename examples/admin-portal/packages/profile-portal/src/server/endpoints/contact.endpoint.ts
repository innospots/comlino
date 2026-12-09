import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { CONTACT_API, CONTACT_READ, CONTACT_UPDATE } from '@example/profile-core/contract'
import { toContactVo } from './contact.mapper.js'
import { CONTACT_UPDATE_SCHEMA, type ContactRequest } from './contact.request.js'

function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

/** Portal-only routes: the caller reads and writes their own contact details. */
export function registerContactEndpoints(api: ApiRegistry, services: ProfileServices): void {
  api.register({
    id: 'example.profile.portal.contact.read',
    method: 'GET',
    path: CONTACT_API,
    access: { type: 'resource', resource: CONTACT_READ, scope: 'tenant' },
    handler: async (request) => {
      const context = authorizationOf(request)
      return toContactVo(await services.contact.get(context, context.principal.id))
    }
  })

  api.register({
    id: 'example.profile.portal.contact.update',
    method: 'PUT',
    path: CONTACT_API,
    access: { type: 'resource', resource: CONTACT_UPDATE, scope: 'tenant' },
    schema: { body: CONTACT_UPDATE_SCHEMA },
    audit: { action: 'example.profile.contact.update', resource: CONTACT_UPDATE },
    handler: async (request) => {
      const context = authorizationOf(request)
      const body = request.body as ContactRequest
      return toContactVo(await services.contact.update(context, context.principal.id, body))
    }
  })
}
