import type { ApiRegistry } from '@comlino/service'
import type { ProfileServices } from '@example/profile-core'
import { registerReadContactEndpoint } from './read-contact.endpoint.js'
import { registerUpdateContactEndpoint } from './update-contact.endpoint.js'

/** Register every portal endpoint owned by the contact feature. */
export function registerContactEndpoints(api: ApiRegistry, services: ProfileServices): void {
  registerReadContactEndpoint(api, services)
  registerUpdateContactEndpoint(api, services)
}
