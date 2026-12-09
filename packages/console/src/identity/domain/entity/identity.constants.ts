/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { AdminSessionEntity } from './admin-session.entity.js'
import { AdminCredentialEntity } from './admin-credential.entity.js'
import { PortalSessionEntity } from './portal-session.entity.js'
import { PortalApiKeyEntity } from './portal-api-key.entity.js'
import { AdminApiKeyEntity } from './admin-api-key.entity.js'
import { AdminUserEntity } from './admin-user.entity.js'
import { PortalUserEntity } from './portal-user.entity.js'
import { PortalCredentialEntity } from './portal-credential.entity.js'

/** All identity entities for schema registration. */
export const ALL_IDENTITY_ENTITIES = [
  AdminUserEntity,
  PortalUserEntity,
  AdminCredentialEntity,
  PortalCredentialEntity,
  AdminSessionEntity,
  PortalSessionEntity,
  AdminApiKeyEntity,
  PortalApiKeyEntity
]
