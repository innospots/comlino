import type { ApiRegistry } from '@comlino/service'
import type { SecurityService } from '@comlino/core/security'
import type { TenantService } from '@comlino/console'
import { assertTenant } from '../../request-context.js'
import { INVITATION_CREATE_SCHEMA } from '../domain/request/tenant.schema.js'

/** One route: `tenant.members.invite`. Domain rules live in the service; this only maps transport. */
export function registerInviteMemberEndpoint(api: ApiRegistry, tenants: TenantService, security: SecurityService): void {
  api.register({
    id: 'tenant.members.invite',
    method: 'POST',
    path: '/api/tenants/:id/invitations',
    access: { type: 'resource', resource: 'tenant.membership:invite', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    audit: { action: 'tenant.members.invite', resource: 'tenant.membership:invite' },
    successStatus: 201,
    schema: { body: INVITATION_CREATE_SCHEMA },
    // The inviter must receive the token: it is the only way to deliver the
    // invitation, and it is returned exactly once. Everything else in the
    // response is still subject to the normal secret-name filtering.
    exposeSecretFields: ['token'],
    handler: async (request) => {
      const tenantId = assertTenant(request.context, (request.params as { id: string }).id)
      const body = request.body as { identity: string; roleTemplateRef?: string }
      const token = security.tokens.randomToken(32)
      const invitation = await tenants.invite(
        {
          tenantId,
          identity: body.identity,
          invitedBy: request.context.principal.id,
          roleTemplateRef: body.roleTemplateRef
        },
        security.tokens.digestToken(token)
      )
      return { ...invitation, token }
    }
  })
}
