import type { ApiRegistry } from '@comlino/service'
import type { SettingsService } from '../service/settings.service.js'
import { registerListSettingEndpoint } from './list-setting.endpoint.js'
import { registerUpdateSettingEndpoint } from './update-setting.endpoint.js'
import { registerListPreferenceEndpoint } from './list-preference.endpoint.js'
import { registerUpdatePreferenceEndpoint } from './update-preference.endpoint.js'

/** Registers every `settings` route. Components call only this aggregator. */
export function registerSettingsEndpoints(api: ApiRegistry, settings: SettingsService): void {
  registerListSettingEndpoint(api, settings)
  registerUpdateSettingEndpoint(api, settings)
  registerListPreferenceEndpoint(api, settings)
  registerUpdatePreferenceEndpoint(api, settings)
}
