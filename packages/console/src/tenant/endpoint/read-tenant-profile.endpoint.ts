import type { ApiRegistry } from '@comlino/service'
import type { TenantProfileService } from '../service/tenant-profile.service.js'
import { assertTenant } from '../../shared/request-context.js'

/** One route: `tenant.profile.read`. Domain rules live in the service; this only maps transport. */
export function registerReadTenantProfileEndpoint(api: ApiRegistry, profiles: TenantProfileService): void {
  api.register({
    id: 'tenant.profile.read',
    method: 'GET',
    path: '/api/tenants/:id/profile',
    access: { type: 'resource', resource: 'tenant.profile:read', scope: 'tenant' },
    handler: (request) => profiles.get(assertTenant(request.context, (request.params as { id: string }).id))
  })
}
