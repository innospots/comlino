import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '@comlino/console'
import { RESET_PASSWORD_SCHEMA } from '../domain/request/identity.schema.js'

/** One route: `iam.users.resetPassword`. Domain rules live in the service; this only maps transport. */
export function registerResetUserPasswordEndpoint(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'iam.users.reset-password',
    method: 'POST',
    path: '/api/iam/users/:id/reset-password',
    summary: 'Reset an administrator password, generating or accepting a temporary password',
    tags: ['admin/iam'],
    access: { type: 'resource', resource: 'admin.iam.user:reset-password', scope: 'system' },
    schema: { body: RESET_PASSWORD_SCHEMA },
    exposeSecretFields: ['temporaryPassword'],
    handler: (request) => {
      const body = request.body as { password?: string | null }
      return identity.resetPassword(request.context.principal, (request.params as { id: string }).id, {
        ...(body.password !== undefined ? { password: body.password } : {})
      })
    }
  })
}
