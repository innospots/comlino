import type { ApiRegistry } from '@comlino/service'
import type { ResourceService } from '../service/resource.service.js'
import { registerListResourceEndpoint } from './list-resource.endpoint.js'
import { registerOptionsResourceEndpoint } from './options-resource.endpoint.js'

/** Registers every `resource` route. Components call only this aggregator. */
export function registerResourceEndpoints(api: ApiRegistry, resources: ResourceService): void {
  registerListResourceEndpoint(api, resources)
  registerOptionsResourceEndpoint(api, resources)
}
