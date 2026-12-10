import type { UserBase, CredentialBase, SessionBase } from '../entity/index.js'
/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session tables keep realms
 * isolated while sharing the same service logic.
 */


/** Realm-specific identity entities. */
export interface IdentityEntitySet {
  user: typeof UserBase
  credential: typeof CredentialBase
  session: typeof SessionBase
}
