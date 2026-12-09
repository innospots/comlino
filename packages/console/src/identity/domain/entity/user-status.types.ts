/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

/** User lifecycle status. */
export type UserStatus = 'ACTIVE' | 'DISABLED' | 'LOCKED'
