import type { ContactService } from './contact/service/contact.service.js'
import type { PreferenceService } from './preference/service/preference.service.js'
import type { ProfileAdminService } from './preference/service/preference.admin.service.js'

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
