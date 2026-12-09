import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { registerContactEndpoints } from './endpoints/contact.endpoint.js'
import { registerPreferenceEndpoints } from './endpoints/preference.endpoint.js'

/**
 * Portal adapter component.
 *
 * `profile` is published by the core extension component; this component only
 * registers portal-only endpoints and never touches the database directly.
 */
export default function component(context: Context): void {
  const services = context.get('profile') as ProfileServices
  const api = context.get('api') as ApiRegistry
  registerPreferenceEndpoints(api, services)
  registerContactEndpoints(api, services)
}

component.inject = ['api', 'profile']
