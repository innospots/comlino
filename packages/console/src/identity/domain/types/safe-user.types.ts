/** User shape safe to return over HTTP. */
export interface SafeUser {
  id: string
  applicationId: string
  username: string
  displayName: string
  email?: string
  phone?: string
  /** Admin realm only: consuming-side user classification (defaults to `opt`). */
  userType?: string
  /** Admin realm only: reserved effective scope/realm; omitted when unset. */
  realm?: string
  status: string
  locale: string
  timezone: string
  lastLoginAt?: Date
  passwordChangeRequired: boolean
  contactBindingRequired: boolean
}

export interface SafeUserProfile extends SafeUser {
  passwordExpired: boolean
}
