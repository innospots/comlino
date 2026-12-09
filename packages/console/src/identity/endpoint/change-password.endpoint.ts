import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import { PASSWORD_CHANGE_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `identity.auth.password.change`. Domain rules live in the service; this only maps transport. */
export function registerChangePasswordEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.password.change',
    method: 'POST',
    path: '/api/auth/password',
    access: { type: 'authenticated' },
    schema: { body: PASSWORD_CHANGE_SCHEMA },
    handler: async (request) => {
      const body = request.body as { currentPassword: string; newPassword: string }
      await identity.changePassword(request.context.principal, body.currentPassword, body.newPassword)
      return { changed: true }
    }
  })
}
