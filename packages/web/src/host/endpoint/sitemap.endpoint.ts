import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { WebHostService } from '../service.js'

export function registerSitemapEndpoint(api: ApiRegistry, host: WebHostService): void {
  api.register({
    id: 'runtime.sitemap',
    method: 'GET',
    path: '/api/sitemap',
    access: { type: 'public' },
    responseMode: 'native',
    handler: async (request: RouteRequest) => host.mergedSitemap(request.context)
  })
}
