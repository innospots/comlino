import type { Context } from 'cordis'
import { registerPreferenceEndpoints } from './endpoints/preference.endpoint.js'

/**
 * Admin adapter component. Domain/database access is provided by the core
 * extension component under the `profile` service key.
 */
export default function component(context: Context): void {
  registerPreferenceEndpoints(context)
}

component.inject = ['api', 'profile']
