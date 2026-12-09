import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'

/** One route: `identity.auth.apikey.revoke`. Domain rules live in the service; this only maps transport. */
export function registerRevokeApiKeyEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.apikey.revoke',
    method: 'DELETE',
    path: '/api/auth/api-keys/:id',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await identity.revokeApiKey(request.context.principal, id)
      return { revoked: true }
    }
  })
}
