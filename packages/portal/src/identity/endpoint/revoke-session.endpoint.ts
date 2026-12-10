import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '@comlino/console'

/** One route: `identity.auth.session.revoke`. Domain rules live in the service; this only maps transport. */
export function registerRevokeSessionEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.session.revoke',
    method: 'DELETE',
    path: '/api/auth/sessions/:id',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await identity.revokeSession(request.context.principal, id)
      return { revoked: true }
    }
  })
}
