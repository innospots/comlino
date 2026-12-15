import type { ApiRegistry } from '@comlino/service'
import type { SettingsService } from '@comlino/console'
import { authorizationOf, tenantOf } from '../../request-context.js'
import { PREFERENCE_UPDATE_SCHEMA } from '../domain/request/settings.schema.js'

/** One route: `profile.preferences.update`. Domain rules live in the service; this only maps transport. */
export function registerUpdatePreferenceEndpoint(api: ApiRegistry, settings: SettingsService): void {
  api.register({
    id: 'profile.preferences.update',
    method: 'PUT',
    path: '/api/profile/preferences/:key',
    access: { type: 'resource', resource: 'profile.setting:update', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    schema: { body: PREFERENCE_UPDATE_SCHEMA },
    handler: async (request) => {
      await settings.set({
        key: (request.params as { key: string }).key,
        scopeKey: 'user',
        tenantId: tenantOf(request.context),
        userId: request.context.principal.id,
        value: (request.body as { value: unknown }).value,
        actor: authorizationOf(request)
      })
      return { updated: true }
    }
  })
}
