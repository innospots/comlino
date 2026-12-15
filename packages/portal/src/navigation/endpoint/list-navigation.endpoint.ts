import type { ApiRegistry } from '@comlino/service'
import type { NavigationService } from '@comlino/console'
import type { IamService } from '@comlino/console'

/** One route: `system.navigation.list`. Domain rules live in the service; this only maps transport. */
export function registerListNavigationEndpoint(api: ApiRegistry, navigation: NavigationService, iam: IamService): void {
  api.register({
    id: 'system.navigation.list',
    method: 'GET',
    path: '/api/system/navigation',
    access: { type: 'resource', resource: 'system.navigation:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const allowed = await iam.effectiveResourceCodes(request.context.principal, request.context.scope)
      return navigation.visible(allowed)
    }
  })
}
