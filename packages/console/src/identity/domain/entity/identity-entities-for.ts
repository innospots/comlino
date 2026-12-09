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
import { IdentityEntitySet } from './identity-entity-set.types.js'
import { PortalCredentialEntity } from './portal-credential.entity.js'

/** Select identity entities for one realm. */
export function identityEntitiesFor(realm: 'admin' | 'portal'): IdentityEntitySet {
  return realm === 'admin'
    ? {
        user: AdminUserEntity,
        credential: AdminCredentialEntity,
        session: AdminSessionEntity,
        apiKey: AdminApiKeyEntity
      }
    : {
        user: PortalUserEntity,
        credential: PortalCredentialEntity,
        session: PortalSessionEntity,
        apiKey: PortalApiKeyEntity
      }
}
