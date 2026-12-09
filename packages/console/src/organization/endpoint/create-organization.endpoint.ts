import type { ApiRegistry } from '@comlino/service'
import type { OrganizationService } from '../service/organization.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { ORGANIZATION_CREATE_SCHEMA } from '../domain/request/organization.schema.js'
import { toOrganizationVo } from '../mapper/organization.mapper.js'

/** One route: `organization.organizations.create`. */
export function registerCreateOrganizationEndpoint(api: ApiRegistry, organizations: OrganizationService): void {
  api.register({
    id: 'organization.organizations.create',
    method: 'POST',
    path: '/api/organizations',
    access: { type: 'resource', resource: 'organization.organization:create', scope: 'tenant' },
    successStatus: 201,
    schema: { body: ORGANIZATION_CREATE_SCHEMA },
    handler: async (request) => {
      const body = request.body as { code: string; name: string; parentId?: string }
      const model = await organizations.create(authorizationOf(request), body)
      return toOrganizationVo(model)
    }
  })
}
