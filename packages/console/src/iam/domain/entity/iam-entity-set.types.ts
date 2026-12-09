/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import type { AdminRoleBindingEntity } from './admin-role-binding.entity.js'
import type { PortalRoleEntity } from './portal-role.entity.js'
import type { PortalRoleBindingEntity } from './portal-role-binding.entity.js'
import type { AdminRoleEntity } from './admin-role.entity.js'
import type { PermissionGrantEntity } from './permission-grant.entity.js'
import type { DataPolicyEntity } from './data-policy.entity.js'

/** Realm-specific IAM role and binding entities. */
export interface IamEntitySet {
  role: typeof AdminRoleEntity | typeof PortalRoleEntity
  roleBinding: typeof AdminRoleBindingEntity | typeof PortalRoleBindingEntity
  grant: typeof PermissionGrantEntity
  dataPolicy: typeof DataPolicyEntity
}
