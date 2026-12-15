import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { PREFERENCE_API, PREFERENCE_UPDATE } from '@example/profile-core/contract'
import { requireAuthorization } from '../../shared/request-authorization.js'
import { toPreferenceVo } from '../mapper/preference.mapper.js'
import type { PreferenceUpdateRequest } from '../domain/request/preference-update.request.js'
import { PREFERENCE_UPDATE_SCHEMA } from '../domain/request/preference-update.schema.js'

export function registerUpdatePreferenceEndpoint(
  api: ApiRegistry,
  services: ProfileServices
): void {
  api.register({
    id: 'example.profile.portal.preferences.update',
    method: 'PUT',
    summary: 'Update current portal preferences',
    tags: ['profile/preference'],
    path: PREFERENCE_API,
    access: { type: 'resource', resource: PREFERENCE_UPDATE, scope: 'tenant' },
    dataScope: { require: 'tenant' },
    schema: { body: PREFERENCE_UPDATE_SCHEMA },
    audit: { action: 'example.profile.preferences.update', resource: PREFERENCE_UPDATE },
    handler: async (request) => {
      const context = requireAuthorization(request)
      return toPreferenceVo(
        await services.preference.update(
          context,
          context.principal.id,
          request.body as PreferenceUpdateRequest
        )
      )
    }
  })
}
