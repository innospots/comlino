import { PermissionGrantEntity, type ConsoleRealmEntities } from '@comlino/console'
import { AdminLoginLogEntity } from './audit/domain/entity/admin-login-log.entity.js'
import { AdminOperationLogEntity } from './audit/domain/entity/admin-operation-log.entity.js'
import { AdminCredentialEntity } from './identity/domain/entity/admin-credential.entity.js'
import { AdminSessionEntity } from './identity/domain/entity/admin-session.entity.js'
import { AdminUserEntity } from './identity/domain/entity/admin-user.entity.js'
import { AdminRoleBindingEntity } from './iam/domain/entity/admin-role-binding.entity.js'
import { AdminRoleEntity } from './iam/domain/entity/admin-role.entity.js'
import { AdminNavigationEntity } from './navigation/domain/entity/admin-navigation.entity.js'

export * from './audit/domain/entity/admin-login-log.entity.js'
export * from './audit/domain/entity/admin-operation-log.entity.js'
export * from './identity/domain/entity/admin-credential.entity.js'
export * from './identity/domain/entity/admin-session.entity.js'
export * from './identity/domain/entity/admin-user.entity.js'
export * from './iam/domain/entity/admin-role-binding.entity.js'
export * from './iam/domain/entity/admin-role.entity.js'
export * from './navigation/domain/entity/admin-navigation.entity.js'

export const adminRealmEntities: ConsoleRealmEntities = {
  identity: { user: AdminUserEntity, credential: AdminCredentialEntity, session: AdminSessionEntity },
  iam: { role: AdminRoleEntity, roleBinding: AdminRoleBindingEntity, grant: PermissionGrantEntity },
  navigation: AdminNavigationEntity,
  audit: { operation: AdminOperationLogEntity, login: AdminLoginLogEntity }
}
