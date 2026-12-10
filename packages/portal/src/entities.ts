import { PermissionGrantEntity, type ConsoleRealmEntities } from '@comlino/console'
import { PortalLoginLogEntity } from './audit/domain/entity/portal-login-log.entity.js'
import { PortalOperationLogEntity } from './audit/domain/entity/portal-operation-log.entity.js'
import { PortalCredentialEntity } from './identity/domain/entity/portal-credential.entity.js'
import { PortalSessionEntity } from './identity/domain/entity/portal-session.entity.js'
import { PortalUserEntity } from './identity/domain/entity/portal-user.entity.js'
import { PortalRoleBindingEntity } from './iam/domain/entity/portal-role-binding.entity.js'
import { PortalRoleEntity } from './iam/domain/entity/portal-role.entity.js'
import { PortalNavigationEntity } from './navigation/domain/entity/portal-navigation.entity.js'

export * from './audit/domain/entity/portal-login-log.entity.js'
export * from './audit/domain/entity/portal-operation-log.entity.js'
export * from './identity/domain/entity/portal-credential.entity.js'
export * from './identity/domain/entity/portal-session.entity.js'
export * from './identity/domain/entity/portal-user.entity.js'
export * from './iam/domain/entity/portal-role-binding.entity.js'
export * from './iam/domain/entity/portal-role.entity.js'
export * from './navigation/domain/entity/portal-navigation.entity.js'

export const portalRealmEntities: ConsoleRealmEntities = {
  identity: { user: PortalUserEntity, credential: PortalCredentialEntity, session: PortalSessionEntity },
  iam: { role: PortalRoleEntity, roleBinding: PortalRoleBindingEntity, grant: PermissionGrantEntity },
  navigation: PortalNavigationEntity,
  audit: { operation: PortalOperationLogEntity, login: PortalLoginLogEntity }
}
