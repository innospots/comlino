import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import {
  PREFERENCE_API,
  PREFERENCE_READ,
  PREFERENCE_UPDATE
} from '@example/profile-core/contract'
import { toPreferenceVo } from './preference.mapper.js'
import { PREFERENCE_UPDATE_SCHEMA, type PreferenceRequest } from './preference.request.js'

function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

/** Portal-only routes: the caller reads and writes their own preferences. */
export function registerPreferenceEndpoints(api: ApiRegistry, services: ProfileServices): void {
  api.register({
    id: 'example.profile.portal.preferences.read',
    method: 'GET',
    path: PREFERENCE_API,
    access: { type: 'resource', resource: PREFERENCE_READ, scope: 'tenant' },
    handler: async (request) => {
      const context = authorizationOf(request)
      return toPreferenceVo(await services.preference.get(context, context.principal.id))
    }
  })

  api.register({
    id: 'example.profile.portal.preferences.update',
    method: 'PUT',
    path: PREFERENCE_API,
    access: { type: 'resource', resource: PREFERENCE_UPDATE, scope: 'tenant' },
    schema: { body: PREFERENCE_UPDATE_SCHEMA },
    audit: { action: 'example.profile.preferences.update', resource: PREFERENCE_UPDATE },
    handler: async (request) => {
      const context = authorizationOf(request)
      const body = request.body as PreferenceRequest
      return toPreferenceVo(await services.preference.update(context, context.principal.id, body))
    }
  })
}
