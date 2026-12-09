import type { ApiRegistry } from '@comlino/service'
import type { OrganizationService } from '../service/organization.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { toOrganizationVo } from '../mapper/organization.mapper.js'

/** One route: `organization.organizations.list`. */
export function registerListOrganizationEndpoint(api: ApiRegistry, organizations: OrganizationService): void {
  api.register({
    id: 'organization.organizations.list',
    method: 'GET',
    path: '/api/organizations',
    access: { type: 'resource', resource: 'organization.organization:list', scope: 'tenant' },
    handler: async (request) => {
      const models = await organizations.list(authorizationOf(request))
      return models.map(toOrganizationVo)
    }
  })
}
