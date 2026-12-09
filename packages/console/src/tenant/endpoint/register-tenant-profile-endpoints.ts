import type { ApiRegistry } from '@comlino/service'
import type { TenantProfileService } from '../service/tenant-profile.service.js'
import { registerReadTenantProfileEndpoint } from './read-tenant-profile.endpoint.js'
import { registerUpdateTenantProfileEndpoint } from './update-tenant-profile.endpoint.js'

/**
 * Registers the tenant-profile routes.
 *
 * The profile service is its own optional component (`console.tenant-profile`),
 * so it registers through this aggregator rather than the tenant one.
 */
export function registerTenantProfileEndpoints(api: ApiRegistry, profiles: TenantProfileService): void {
  registerReadTenantProfileEndpoint(api, profiles)
  registerUpdateTenantProfileEndpoint(api, profiles)
}
