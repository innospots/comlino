import type { SafeUser } from '../types/safe-user.types.js'

/** Map a persisted user row to the transport-safe shape. */
export function toSafeUser(
  user: {
    userId: string
    applicationId: string
    usernameNormalized: string
    displayName: string
    emailNormalized?: string
    phoneNormalized?: string
    userType?: string
    realm?: string
    status: string
    locale: string
    timezone: string
    lastLoginAt?: Date
    passwordChangeRequired?: boolean
  },
  options: { verificationEnabled: boolean }
): SafeUser {
  return {
    id: user.userId,
    applicationId: user.applicationId,
    username: user.usernameNormalized,
    displayName: user.displayName,
    ...(user.emailNormalized !== undefined ? { email: user.emailNormalized } : {}),
    ...(user.phoneNormalized !== undefined ? { phone: user.phoneNormalized } : {}),
    ...(user.userType !== undefined ? { userType: user.userType } : {}),
    ...(user.realm !== undefined ? { realm: user.realm } : {}),
    status: user.status,
    locale: user.locale,
    timezone: user.timezone,
    ...(user.lastLoginAt !== undefined ? { lastLoginAt: user.lastLoginAt } : {}),
    passwordChangeRequired: user.passwordChangeRequired === true,
    contactBindingRequired:
      options.verificationEnabled && (!user.emailNormalized || !user.phoneNormalized)
  }
}
