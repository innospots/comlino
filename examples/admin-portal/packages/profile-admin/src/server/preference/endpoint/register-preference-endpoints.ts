import type { Context } from 'cordis'
import { registerListPreferencesEndpoint } from './list-preferences.endpoint.js'
import { registerReadPreferenceEndpoint } from './read-preference.endpoint.js'

/** Register every admin endpoint owned by the preference feature. */
export function registerPreferenceEndpoints(context: Context): void {
  registerListPreferencesEndpoint(context)
  registerReadPreferenceEndpoint(context)
}
