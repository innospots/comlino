import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { ADMIN_PREFERENCE_API, ADMIN_PREFERENCE_READ } from '@example/profile-core/contract'
import { requireAuthorization } from '../../shared/request-authorization.js'
import type { AdminPreferenceDetailParams } from '../domain/request/preference-detail.params.js'
import { ADMIN_PREFERENCE_DETAIL_SCHEMA } from '../domain/request/preference-detail.schema.js'
import { toAdminPreferenceVo } from '../mapper/preference.mapper.js'

export function registerReadPreferenceEndpoint(context: Context): void {
  const api = context.get('api') as ApiRegistry
  const services = context.get('profile') as ProfileServices

  api.register({
    id: 'example.profile.admin.preferences.read',
    method: 'GET',
    summary: 'Read a tenant preference',
    tags: ['admin/preferences'],
    path: `${ADMIN_PREFERENCE_API}/:tenantId/:principalId`,
    access: { type: 'resource', resource: ADMIN_PREFERENCE_READ, scope: 'system' },
    schema: { params: ADMIN_PREFERENCE_DETAIL_SCHEMA },
    handler: async (request) => {
      const authorization = requireAuthorization(request)
      const params = request.params as AdminPreferenceDetailParams
      const model = await services.admin.get(authorization, params.tenantId, params.principalId)
      return toAdminPreferenceVo(model)
    }
  })
}
