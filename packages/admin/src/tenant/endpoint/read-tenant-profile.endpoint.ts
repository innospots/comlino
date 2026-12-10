import type { ApiRegistry } from '@comlino/service'
import type { TenantProfileService } from '@comlino/console'

/** One route: `tenant.profile.read`. Domain rules live in the service; this only maps transport. */
export function registerReadTenantProfileEndpoint(api: ApiRegistry, profiles: TenantProfileService): void {
  api.register({
    id: 'tenant.profile.read',
    method: 'GET',
    path: '/api/tenants/:id/profile',
    access: { type: 'resource', resource: 'admin.tenant.profile:read', scope: 'system' },
    handler: (request) => profiles.get((request.params as { id: string }).id)
  })
}
