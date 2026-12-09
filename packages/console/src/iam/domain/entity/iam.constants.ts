/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import { AdminRoleBindingEntity } from './admin-role-binding.entity.js'
import { PortalRoleEntity } from './portal-role.entity.js'
import { PortalRoleBindingEntity } from './portal-role-binding.entity.js'
import { AdminRoleEntity } from './admin-role.entity.js'
import { PermissionGrantEntity } from './permission-grant.entity.js'
import { DataPolicyEntity } from './data-policy.entity.js'

/** All IAM entities for schema registration. */
export const ALL_IAM_ENTITIES = [
  AdminRoleEntity,
  PortalRoleEntity,
  AdminRoleBindingEntity,
  PortalRoleBindingEntity,
  PermissionGrantEntity,
  DataPolicyEntity
]
