import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { WebHostService } from '../service.js'

export function registerFragmentEndpoint(api: ApiRegistry, host: WebHostService): void {
  api.register({
    id: 'runtime.fragments.get',
    method: 'GET',
    path: '/api/fragments/:id',
    access: { type: 'public' },
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    responseMode: 'native',
    handler: async (request: RouteRequest) =>
      host.fragmentResource((request.params as { id: string }).id, request.context)
  })
}
