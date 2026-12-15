import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { PREFERENCE_API, PREFERENCE_READ } from '@example/profile-core/contract'
import { requireAuthorization } from '../../shared/request-authorization.js'
import { toPreferenceVo } from '../mapper/preference.mapper.js'

export function registerReadPreferenceEndpoint(
  api: ApiRegistry,
  services: ProfileServices
): void {
  api.register({
    id: 'example.profile.portal.preferences.read',
    method: 'GET',
    summary: 'Read current portal preferences',
    tags: ['profile/preference'],
    path: PREFERENCE_API,
    access: { type: 'resource', resource: PREFERENCE_READ, scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const context = requireAuthorization(request)
      return toPreferenceVo(await services.preference.get(context, context.principal.id))
    }
  })
}
