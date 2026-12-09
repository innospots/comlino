import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'

/**
 * One route: `identity.auth.apikey.list`.
 *
 * Scoped to the caller by construction (the service queries by `userId`), so it
 * needs only a session: there is no cross-user data to authorize against, and a
 * resource code would make the page unusable for a member who holds no IAM grant.
 */
export function registerListApiKeyEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.apikey.list',
    method: 'GET',
    path: '/api/auth/api-keys',
    access: { type: 'authenticated' },
    handler: (request) => identity.listApiKeys(request.context.principal)
  })
}
