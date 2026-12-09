/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import { IamEntitySet } from './iam-entity-set.types.js'
import { AdminRoleBindingEntity } from './admin-role-binding.entity.js'
import { PortalRoleEntity } from './portal-role.entity.js'
import { PortalRoleBindingEntity } from './portal-role-binding.entity.js'
import { AdminRoleEntity } from './admin-role.entity.js'
import { PermissionGrantEntity } from './permission-grant.entity.js'
import { DataPolicyEntity } from './data-policy.entity.js'

/** Select the IAM entities for one realm. */
export function iamEntitiesFor(realm: 'admin' | 'portal'): IamEntitySet {
  return realm === 'admin'
    ? {
        role: AdminRoleEntity,
        roleBinding: AdminRoleBindingEntity,
        grant: PermissionGrantEntity,
        dataPolicy: DataPolicyEntity
      }
    : {
        role: PortalRoleEntity,
        roleBinding: PortalRoleBindingEntity,
        grant: PermissionGrantEntity,
        dataPolicy: DataPolicyEntity
      }
}
