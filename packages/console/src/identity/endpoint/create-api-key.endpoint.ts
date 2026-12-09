import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import { API_KEY_CREATE_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.apikey.create`. Domain rules live in the service; this only maps transport. */
export function registerCreateApiKeyEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.apikey.create',
    method: 'POST',
    path: '/api/auth/api-keys',
    access: { type: 'authenticated' },
    successStatus: 201,
    schema: { body: API_KEY_CREATE_SCHEMA },
    handler: (request) =>
      identity.createApiKey(request.context.principal, request.body as { name: string; ttlMs?: number })
  })
}
