import type { ApiRegistry } from '@comlino/service'
import type { SettingsService } from '../service/settings.service.js'
import { authorizationOf, tenantOf } from '../../shared/request-context.js'
import { SETTING_UPDATE_SCHEMA } from '../domain/request/settings.schema.js'

/** One route: `system.settings.update`. Domain rules live in the service; this only maps transport. */
export function registerUpdateSettingEndpoint(api: ApiRegistry, settings: SettingsService): void {
  api.register({
    id: 'system.settings.update',
    method: 'PUT',
    path: '/api/system/settings/:key',
    access: { type: 'resource', resource: 'system.setting:update', scope: 'tenant' },
    schema: { body: SETTING_UPDATE_SCHEMA },
    handler: async (request) => {
      const body = request.body as { value: unknown; scope: 'app' | 'tenant' }
      await settings.set({
        key: (request.params as { key: string }).key,
        scopeKey: body.scope,
        tenantId: tenantOf(request.context),
        value: body.value,
        actor: authorizationOf(request)
      })
      return { updated: true }
    }
  })
}
