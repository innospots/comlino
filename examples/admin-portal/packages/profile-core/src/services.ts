import type { ContactService } from './domains/contact/service/contact.service.js'
import type { PreferenceService } from './domains/preference/service/preference.service.js'
import type { ProfileAdminService } from './domains/preference/service/preference.admin.service.js'

/**
 * Services published by the core extension component under the Cordis service
 * key `profile`. Admin and portal adapters consume these services; they never
 * construct repositories or touch the database themselves.
 */
export interface ProfileServices {
  preference: PreferenceService
  contact: ContactService
  admin: ProfileAdminService
}
