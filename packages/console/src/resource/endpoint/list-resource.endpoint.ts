import type { ApiRegistry } from '@comlino/service'
import type { ResourceService } from '../service/resource.service.js'

/** One route: `iam.resources.catalog`. Domain rules live in the service; this only maps transport. */
export function registerListResourceEndpoint(api: ApiRegistry, resources: ResourceService): void {
  api.register({
    id: 'iam.resources.catalog',
    method: 'GET',
    path: '/api/iam/resources',
    access: { type: 'resource', resource: 'iam.resource:list', scope: 'tenant' },
    handler: () => resources.list()
  })
}
