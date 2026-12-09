/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import type { AdminSessionEntity } from './admin-session.entity.js'
import type { AdminCredentialEntity } from './admin-credential.entity.js'
import type { PortalSessionEntity } from './portal-session.entity.js'
import type { PortalApiKeyEntity } from './portal-api-key.entity.js'
import type { AdminApiKeyEntity } from './admin-api-key.entity.js'
import type { AdminUserEntity } from './admin-user.entity.js'
import type { PortalUserEntity } from './portal-user.entity.js'
import type { PortalCredentialEntity } from './portal-credential.entity.js'

/** Realm-specific identity entities. */
export interface IdentityEntitySet {
  user: typeof AdminUserEntity | typeof PortalUserEntity
  credential: typeof AdminCredentialEntity | typeof PortalCredentialEntity
  session: typeof AdminSessionEntity | typeof PortalSessionEntity
  apiKey: typeof AdminApiKeyEntity | typeof PortalApiKeyEntity
}
