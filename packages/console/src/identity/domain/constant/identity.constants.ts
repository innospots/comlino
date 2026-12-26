import { CommonCodes, ValidationError, type IdentityOtpChannel } from '@comlino/base'

export const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const PHONE = /^\+?[0-9]{5,20}$/

/** Default lifetime for administrator-reset temporary passwords (7 days). */
export const TEMPORARY_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const PASSWORD_RESET_OTP_TTL_MS = 15 * 60 * 1000
export const OTP_RESEND_INTERVAL_MS = 60 * 1000
export const MAX_OTP_ATTEMPTS = 5

/** Default classification for Admin users (`adm_user.user_type`). */
export const ADMIN_USER_TYPE_DEFAULT = 'opt'
/** Maximum length for free-form user classification and reserved realm fields. */
export const USER_CLASSIFICATION_MAX_LENGTH = 32

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function normalizeEmail(value: string): string {
  const normalized = value.trim().toLowerCase()
  if (!EMAIL.test(normalized)) {
    throw new ValidationError(
      [{ field: 'email', code: 'INVALID_EMAIL', message: 'invalid email' }],
      CommonCodes.VALIDATION_FAILED
    )
  }
  return normalized
}

export function normalizePhone(value: string): string {
  const normalized = value.trim().replace(/[\s-]/g, '')
  if (!PHONE.test(normalized)) {
    throw new ValidationError(
      [{ field: 'phone', code: 'INVALID_PHONE', message: 'invalid phone' }],
      CommonCodes.VALIDATION_FAILED
    )
  }
  return normalized
}

/** Parse a body that must carry exactly one of `email` or `phone`. */
export function parseContactIdentifier(input: { email?: unknown; phone?: unknown }): {
  channel: IdentityOtpChannel
  target: string
} {
  const email = typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
  const phone = typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
  if ((email === undefined) === (phone === undefined)) {
    throw new ValidationError(
      [
        {
          field: email === undefined ? 'email' : 'phone',
          code: 'INVALID',
          message: 'provide exactly one of email or phone'
        }
      ],
      CommonCodes.VALIDATION_FAILED
    )
  }
  return email !== undefined
    ? { channel: 'email', target: normalizeEmail(email) }
    : { channel: 'sms', target: normalizePhone(phone!) }
}

/** Candidate account identifiers for login (username/email/phone unified namespace). */
export function loginIdentifiers(value: string): string[] {
  const candidates = [normalizeUsername(value)]
  try {
    const phone = normalizePhone(value)
    if (!candidates.includes(phone)) candidates.push(phone)
  } catch {
    // not a phone-shaped identifier
  }
  return candidates
}
