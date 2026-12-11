import type { ApiRegistry } from '@comlino/service'
import type { NavigationService, NavigationUpdateInput } from '@comlino/console'
import { NAVIGATION_UPDATE_SCHEMA } from '../domain/request/navigation.schema.js'

/** One route: `system.navigation.update`. Domain rules live in the service; this only maps transport. */
export function registerUpdateNavigationEndpoint(api: ApiRegistry, navigation: NavigationService): void {
  api.register({
    id: 'system.navigation.update',
    method: 'PATCH',
    path: '/api/system/navigation/:code',
    access: { type: 'resource', resource: 'admin.system.navigation:update', scope: 'system' },
    schema: { body: NAVIGATION_UPDATE_SCHEMA },
    handler: async (request) => {
      await navigation.update((request.params as { code: string }).code, request.body as NavigationUpdateInput)
      return { updated: true }
    }
  })
}
