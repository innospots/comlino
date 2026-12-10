import type { ApiRegistry } from '@comlino/service'
import type { WebHostService } from '../service.js'
import { registerSitemapEndpoint } from './sitemap.endpoint.js'
import { registerPageEndpoint } from './page.endpoint.js'
import { registerFragmentEndpoint } from './fragment.endpoint.js'

export function registerRuntimeEndpoints(api: ApiRegistry, host: WebHostService): void {
  registerSitemapEndpoint(api, host)
  registerPageEndpoint(api, host)
  registerFragmentEndpoint(api, host)
}
