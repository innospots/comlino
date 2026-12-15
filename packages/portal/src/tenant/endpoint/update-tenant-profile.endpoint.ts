import type { ApiRegistry } from '@comlino/service'
import type { TenantProfileInput, TenantProfileService } from '@comlino/console'
import { assertTenant } from '../../request-context.js'
import { PROFILE_UPDATE_SCHEMA } from '../domain/request/tenant.schema.js'

/** One route: `tenant.profile.update`. Domain rules live in the service; this only maps transport. */
export function registerUpdateTenantProfileEndpoint(api: ApiRegistry, profiles: TenantProfileService): void {
  api.register({
    id: 'tenant.profile.update',
    method: 'PUT',
    path: '/api/tenants/:id/profile',
    access: { type: 'resource', resource: 'tenant.profile:update', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    schema: { body: PROFILE_UPDATE_SCHEMA },
    handler: (request) => profiles.upsert(assertTenant(request.context, (request.params as { id: string }).id), request.body as TenantProfileInput)
  })
}
