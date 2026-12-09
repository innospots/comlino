import { defineCodes } from '@comlino/base'

/** Contact-specific business status codes. */
export const ContactCodes = defineCodes('PROFILE_CONTACT', {
  INVALID_EMAIL: {
    httpStatus: 422,
    messageKey: 'profile.contact.invalidEmail'
  },
  INVALID_WEBSITE: {
    httpStatus: 422,
    messageKey: 'profile.contact.invalidWebsite'
  }
})
