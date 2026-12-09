import type { ApiRegistry } from '@comlino/service'
import type { SecurityService } from '@comlino/core/security'
import type { TenantService } from '../service/tenant.service.js'
import { INVITATION_ACCEPT_SCHEMA } from '../domain/request/tenant.schema.js'

/** One route: `tenant.invitations.accept`. Domain rules live in the service; this only maps transport. */
export function registerAcceptInvitationEndpoint(api: ApiRegistry, tenants: TenantService, security: SecurityService): void {
  api.register({
    id: 'tenant.invitations.accept',
    method: 'POST',
    path: '/api/invitations/accept',
    access: { type: 'authenticated' },
    schema: { body: INVITATION_ACCEPT_SCHEMA },
    handler: async (request) => {
      const token = (request.body as { token: string }).token
      return tenants.acceptInvitation({
        tokenHash: security.tokens.digestToken(token),
        userId: request.context.principal.id
      })
    }
  })
}
