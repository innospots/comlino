import type { Context } from 'cordis'
import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import {
  ADMIN_PREFERENCE_API,
  ADMIN_PREFERENCE_LIST,
  ADMIN_PREFERENCE_READ
} from '@example/profile-core/contract'
import { toAdminPreferenceVo } from './preference.mapper.js'
import {
  ADMIN_PREFERENCE_DETAIL_SCHEMA,
  ADMIN_PREFERENCE_LIST_SCHEMA,
  type AdminPreferenceDetailParams,
  type AdminPreferenceListQuery
} from './preference.request.js'
import type { AdminPreferencePageVo } from './preference.vo.js'

const DEFAULT_PAGE_SIZE = 20

function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

/**
 * Admin-only routes. They call the core admin service; cross-tenant database
 * access stays in profile-core, and no portal endpoint is imported.
 */
export function registerPreferenceEndpoints(context: Context): void {
  const api = context.get('api') as ApiRegistry
  const services = context.get('profile') as ProfileServices

  api.register({
    id: 'example.profile.admin.preferences.list',
    method: 'GET',
    path: ADMIN_PREFERENCE_API,
    access: { type: 'resource', resource: ADMIN_PREFERENCE_LIST, scope: 'system' },
    schema: { querystring: ADMIN_PREFERENCE_LIST_SCHEMA },
    handler: async (request): Promise<AdminPreferencePageVo> => {
      const authorization = authorizationOf(request)
      const query = (request.query ?? {}) as AdminPreferenceListQuery
      const page = Math.max(1, Number(query.page ?? 1))
      const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? DEFAULT_PAGE_SIZE)))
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

  api.register({
    id: 'example.profile.admin.preferences.read',
    method: 'GET',
    path: `${ADMIN_PREFERENCE_API}/:tenantId/:principalId`,
    access: { type: 'resource', resource: ADMIN_PREFERENCE_READ, scope: 'system' },
    schema: { params: ADMIN_PREFERENCE_DETAIL_SCHEMA },
    handler: async (request) => {
      const authorization = authorizationOf(request)
      const params = request.params as AdminPreferenceDetailParams
      const entity = await services.admin.get(authorization, params.tenantId, params.principalId)
      return toAdminPreferenceVo(entity)
    }
  })
}
