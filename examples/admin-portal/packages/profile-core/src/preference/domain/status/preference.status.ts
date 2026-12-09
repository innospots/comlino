import { defineCodes } from '@comlino/base'

/** Preference-specific business status codes. */
export const PreferenceCodes = defineCodes('PROFILE_PREFERENCE', {
  INVALID_LOCALE: {
    httpStatus: 422,
    messageKey: 'profile.preference.invalidLocale'
  },
  INVALID_TIMEZONE: {
    httpStatus: 422,
    messageKey: 'profile.preference.invalidTimezone'
  }
})
