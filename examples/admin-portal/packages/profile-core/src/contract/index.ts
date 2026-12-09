/**
 * Package-level contract: extension identities plus the domain contracts.
 *
 * Portal/admin packages import resource codes and paths from
 * `@example/profile-core/contract`; each business domain owns its own file.
 */
export const PROFILE_CORE_EXTENSION_ID = 'example.profile.core'
export const PROFILE_PORTAL_EXTENSION_ID = 'example.profile.portal'
export const PROFILE_ADMIN_EXTENSION_ID = 'example.profile.admin'

export * from '../domains/contact/contract.js'
export * from '../domains/preference/contract.js'
