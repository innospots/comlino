import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { WebHostService } from '../service.js'

export function registerSitemapEndpoint(api: ApiRegistry, host: WebHostService): void {
  api.register({
    id: 'runtime.sitemap',
    method: 'GET',
    path: '/api/sitemap',
    access: { type: 'public' },
    // Runtime endpoints opt in to restricted sessions and narrow the payload
    // inside WebHostService; every other public route stays default-deny.
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    responseMode: 'native',
    handler: async (request: RouteRequest) => host.mergedSitemap(request.context)
  })
}
