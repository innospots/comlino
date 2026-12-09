import type { ApiRegistry } from '@comlino/service'
import type { SettingsService } from '../service/settings.service.js'
import { tenantOf } from '../../shared/request-context.js'

/** One route: `system.settings.list`. Domain rules live in the service; this only maps transport. */
export function registerListSettingEndpoint(api: ApiRegistry, settings: SettingsService): void {
  api.register({
    id: 'system.settings.list',
    method: 'GET',
    path: '/api/system/settings',
    access: { type: 'resource', resource: 'system.setting:list', scope: 'tenant' },
    handler: (request) => settings.list({ tenantId: tenantOf(request.context), locale: request.context.locale })
  })
}
