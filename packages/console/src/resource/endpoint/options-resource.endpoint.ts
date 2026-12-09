import type { ApiRegistry } from '@comlino/service'
import type { ResourceService } from '../service/resource.service.js'

/** One route: `iam.resources.options`. Domain rules live in the service; this only maps transport. */
export function registerOptionsResourceEndpoint(api: ApiRegistry, resources: ResourceService): void {
  api.register({
    id: 'iam.resources.options',
    method: 'GET',
    path: '/api/iam/resources/options',
    access: { type: 'resource', resource: 'iam.resource:list', scope: 'tenant' },
    handler: async () => {
      const catalog = await resources.list()
      return catalog
        .filter((resource) => resource.status === 'ACTIVE')
        .map((resource) => ({ label: resource.code, value: resource.code, scope: resource.scopeType }))
    }
  })
}
