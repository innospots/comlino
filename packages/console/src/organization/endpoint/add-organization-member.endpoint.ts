import type { ApiRegistry } from '@comlino/service'
import type { OrganizationService } from '../service/organization.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { ORGANIZATION_MEMBER_SCHEMA } from '../domain/request/organization.schema.js'

/** One route: `organization.members.add`. */
export function registerAddOrganizationMemberEndpoint(api: ApiRegistry, organizations: OrganizationService): void {
  api.register({
    id: 'organization.members.add',
    method: 'POST',
    path: '/api/organizations/:id/members',
    access: { type: 'resource', resource: 'organization.member:add', scope: 'tenant' },
    schema: { body: ORGANIZATION_MEMBER_SCHEMA },
    handler: async (request) => {
      await organizations.addMember(authorizationOf(request), {
        organizationId: (request.params as { id: string }).id,
        userId: (request.body as { userId: string }).userId
      })
      return { added: true }
    }
  })
}
