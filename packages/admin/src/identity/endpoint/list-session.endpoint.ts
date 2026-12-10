import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '@comlino/console'

/** One route: `identity.auth.sessions`. Domain rules live in the service; this only maps transport. */
export function registerListSessionEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.sessions',
    method: 'GET',
    path: '/api/auth/sessions',
    access: { type: 'authenticated' },
    handler: (request) => identity.listSessions(request.context.principal)
  })
}
