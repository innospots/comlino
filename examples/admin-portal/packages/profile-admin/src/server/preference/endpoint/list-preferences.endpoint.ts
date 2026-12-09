import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { ADMIN_PREFERENCE_API, ADMIN_PREFERENCE_LIST } from '@example/profile-core/contract'
import { requireAuthorization } from '../../shared/request-authorization.js'
import type { AdminPreferencePageVo } from '../domain/vo/admin-preference-page.vo.js'
import type { AdminPreferenceListQuery } from '../domain/request/preference-list.query.js'
import { ADMIN_PREFERENCE_LIST_SCHEMA } from '../domain/request/preference-list.schema.js'
import { toAdminPreferenceVo } from '../mapper/preference.mapper.js'
import { DEFAULT_PREFERENCE_PAGE_SIZE } from '../preference.constants.js'

export function registerListPreferencesEndpoint(context: Context): void {
  const api = context.get('api') as ApiRegistry
  const services = context.get('profile') as ProfileServices

  api.register({
    id: 'example.profile.admin.preferences.list',
    method: 'GET',
    summary: 'List tenant preferences',
    tags: ['admin/preferences'],
    path: ADMIN_PREFERENCE_API,
    access: { type: 'resource', resource: ADMIN_PREFERENCE_LIST, scope: 'system' },
    schema: { querystring: ADMIN_PREFERENCE_LIST_SCHEMA },
    handler: async (request): Promise<AdminPreferencePageVo> => {
      const authorization = requireAuthorization(request)
      const query = (request.query ?? {}) as AdminPreferenceListQuery
      const page = Math.max(1, Number(query.page ?? 1))
      const pageSize = Math.min(
        100,
        Math.max(1, Number(query.pageSize ?? DEFAULT_PREFERENCE_PAGE_SIZE))
      )
      const result = await services.admin.list(authorization, {
        ...(query.tenantId !== undefined ? { tenantId: query.tenantId } : {}),
        page,
        pageSize
      })
      return {
        items: result.items.map(toAdminPreferenceVo),
        total: result.total,
        page,
        pageSize
      }
    }
  })
}
