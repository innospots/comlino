import type { ApiRegistry } from '@comlino/service'
import type { SettingsService } from '../service/settings.service.js'
import { tenantOf } from '../../shared/request-context.js'

/** One route: `profile.preferences.list`. Domain rules live in the service; this only maps transport. */
export function registerListPreferenceEndpoint(api: ApiRegistry, settings: SettingsService): void {
  api.register({
    id: 'profile.preferences.list',
    method: 'GET',
    path: '/api/profile/preferences',
    access: { type: 'resource', resource: 'profile.setting:read', scope: 'tenant' },
    handler: (request) => settings.list({ tenantId: tenantOf(request.context), userId: request.context.principal.id })
  })
}
