import type { ResourceDefinition } from '@comlino/core/runtime'
import {
  CONTACT_READ,
  CONTACT_UPDATE,
  PREFERENCE_READ,
  PREFERENCE_UPDATE
} from '@example/profile-core/contract'

/** Portal-only resource declarations. Admin resources live in profile-admin. */
export const PORTAL_RESOURCES: ReadonlyArray<ResourceDefinition> = [
  {
    code: PREFERENCE_READ,
    labelKey: 'example.profile.preference.read',
    scope: 'tenant',
    targets: ['portal']
  },
  {
    code: PREFERENCE_UPDATE,
    labelKey: 'example.profile.preference.update',
    scope: 'tenant',
    targets: ['portal']
  },
  {
    code: CONTACT_READ,
    labelKey: 'example.profile.contact.read',
    scope: 'tenant',
    targets: ['portal']
  },
  {
    code: CONTACT_UPDATE,
    labelKey: 'example.profile.contact.update',
    scope: 'tenant',
    targets: ['portal']
  }
]
