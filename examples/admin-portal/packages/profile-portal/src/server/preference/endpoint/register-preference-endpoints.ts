import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { registerReadPreferenceEndpoint } from './read-preference.endpoint.js'
import { registerUpdatePreferenceEndpoint } from './update-preference.endpoint.js'

/** Register every portal endpoint owned by the preference feature. */
export function registerPreferenceEndpoints(api: ApiRegistry, services: ProfileServices): void {
  registerReadPreferenceEndpoint(api, services)
  registerUpdatePreferenceEndpoint(api, services)
}
