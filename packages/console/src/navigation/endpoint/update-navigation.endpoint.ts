import type { ApiRegistry } from '@comlino/service'
import type { NavigationService } from '../service/navigation.service.js'
import { NAVIGATION_UPDATE_SCHEMA } from '../domain/request/navigation.schema.js'

/** One route: `system.navigation.update`. Domain rules live in the service; this only maps transport. */
export function registerUpdateNavigationEndpoint(api: ApiRegistry, navigation: NavigationService): void {
  api.register({
    id: 'system.navigation.update',
    method: 'PATCH',
    path: '/api/system/navigation/:code',
    access: { type: 'resource', resource: 'system.navigation:update', scope: 'tenant' },
    schema: { body: NAVIGATION_UPDATE_SCHEMA },
    handler: async (request) => {
      await navigation.update((request.params as { code: string }).code, request.body as never)
      return { updated: true }
    }
  })
}
