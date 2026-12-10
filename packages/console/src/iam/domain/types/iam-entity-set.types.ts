import type { RoleBase, RoleBindingBase } from '../entity/index.js'
/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import type { PermissionGrantEntity } from '../entity/permission-grant.entity.js'

/** Realm-specific IAM role and binding entities. */
export interface IamEntitySet {
  role: typeof RoleBase
  roleBinding: typeof RoleBindingBase
  grant: typeof PermissionGrantEntity
}
