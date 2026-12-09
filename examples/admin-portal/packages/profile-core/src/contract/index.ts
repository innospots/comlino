/**
 * Package-level contract: extension identities plus the domain constants.
 *
 * Portal/admin packages import resource codes and paths from
 * `@example/profile-core/contract`; each business feature owns its constants.
 */
export const PROFILE_CORE_EXTENSION_ID = 'example.profile.core'
export const PROFILE_PORTAL_EXTENSION_ID = 'example.profile.portal'
export const PROFILE_ADMIN_EXTENSION_ID = 'example.profile.admin'

export * from '../contact/domain/constants/contact.constants.js'
export * from '../preference/domain/constants/preference.constants.js'
export * from '../preference/domain/constants/preference.admin.constants.js'
