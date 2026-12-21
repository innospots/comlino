import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { WebHostService } from '../service.js'

export function registerPageEndpoint(api: ApiRegistry, host: WebHostService): void {
  api.register({
    id: 'runtime.pages.get',
    method: 'GET',
    path: '/api/pages/:id',
    access: { type: 'public' },
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    responseMode: 'native',
    handler: async (request: RouteRequest) =>
      host.pageResource((request.params as { id: string }).id, request.context)
  })
}
