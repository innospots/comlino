/**
 * Resources this module owns.
 *
 * Declared separately from the component that checks them: contributions are
 * collected in the start phase, before any component runs, so the resource codes
 * exist by the time a route's `access` policy is evaluated.
 */
import type { ResourceDefinition } from '@comlino/core/runtime'

/** Resource code guarding the preference endpoints. */
export const PREFERENCE_RESOURCE = 'profile.preference:read'

/** Resource declarations contributed by this module. */
export const resources: ReadonlyArray<ResourceDefinition> = [
  {
    code: PREFERENCE_RESOURCE,
    labelKey: 'profile.preference.read',
    scope: 'tenant',
    targets: ['portal']
  }
]
