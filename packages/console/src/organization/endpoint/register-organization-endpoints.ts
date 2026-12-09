import type { ApiRegistry } from '@comlino/service'
import type { OrganizationService } from '../service/organization.service.js'
import { registerListOrganizationEndpoint } from './list-organization.endpoint.js'
import { registerCreateOrganizationEndpoint } from './create-organization.endpoint.js'
import { registerAddOrganizationMemberEndpoint } from './add-organization-member.endpoint.js'

/** Registers every `organization` route. Components call only this aggregator. */
export function registerOrganizationEndpoints(api: ApiRegistry, organizations: OrganizationService): void {
  registerListOrganizationEndpoint(api, organizations)
  registerCreateOrganizationEndpoint(api, organizations)
  registerAddOrganizationMemberEndpoint(api, organizations)
}
