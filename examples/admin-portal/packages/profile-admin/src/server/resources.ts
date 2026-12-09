import type { ResourceDefinition } from '@comlino/core/runtime'
import { ADMIN_PREFERENCE_LIST, ADMIN_PREFERENCE_READ } from '@example/profile-core/contract'

/** Admin-only resource declarations, all at system scope. */
export const ADMIN_RESOURCES: ReadonlyArray<ResourceDefinition> = [
  {
    code: ADMIN_PREFERENCE_LIST,
    labelKey: 'example.profile.admin.preference.list',
    scope: 'system',
    targets: ['admin']
  },
  {
    code: ADMIN_PREFERENCE_READ,
    labelKey: 'example.profile.admin.preference.read',
    scope: 'system',
    targets: ['admin']
  }
]
