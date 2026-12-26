import {
  CommonCodes,
  ConflictError,
  ValidationError
} from '@comlino/base'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import {
  ADMIN_USER_TYPE_DEFAULT,
  USERNAME,
  USER_CLASSIFICATION_MAX_LENGTH,
  normalizeEmail,
  normalizePhone,
  normalizeUsername
} from '../domain/constant/identity.constants.js'
import type { CredentialBase, UserBase } from '../domain/entity/index.js'
import { toSafeUser } from '../domain/mapper/safe-user.mapper.js'
import type { SafeUser } from '../domain/types/safe-user.types.js'
import type { IdentityAuditEvent } from './identity.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface RegistrationInput {
  username?: string
  password: string
  displayName?: string
  email?: string
  phone?: string
  locale?: string
  timezone?: string
}

export interface RegistrationOptions {
  passwordChangeRequired?: boolean
  /** Admin realm only: free-form user classification; defaults to `opt`. */
  userType?: string
  /** Admin realm only: reserved effective scope/realm for the user. */
  realm?: string
}

export interface IdentityRegistrationServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  entities: { user: typeof UserBase; credential: typeof CredentialBase }
  passwords: PasswordHasher
  verificationEnabled?: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

function invalid(field: string, message: string): ValidationError {
  return new ValidationError(
    [{ field, code: 'INVALID', message }],
    CommonCodes.VALIDATION_FAILED
  )
}

function normalizeClassification(value: string | undefined, field: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw invalid(field, `${field} must be a string`)
  const trimmed = value.trim()
  if (trimmed === '') return undefined
  if (trimmed.length > USER_CLASSIFICATION_MAX_LENGTH) {
    throw invalid(field, `${field} must be at most ${USER_CLASSIFICATION_MAX_LENGTH} characters`)
  }
  return trimmed
}

/** Basic identity registration: account identifier rules, uniqueness and persistence. */
export class IdentityRegistrationService {
  private readonly users: BoundaryRepository<UserBase>
  private readonly credentials: BoundaryRepository<CredentialBase>

  constructor(
    private readonly options: IdentityRegistrationServiceOptions,
    private readonly db: DatabaseService
  ) {
    this.users = db.boundaryRepository(options.entities.user, { applicationId: options.applicationId })
    this.credentials = db.boundaryRepository(options.entities.credential, {
      applicationId: options.applicationId
    })
  }

  async register(
    input: RegistrationInput,
    options: RegistrationOptions = {}
  ): Promise<SafeUser> {
    if (!input.password || input.password.length < 8) {
      throw invalid('password', 'password must be at least 8 characters')
    }
    const usernameInput = typeof input.username === 'string' ? input.username.trim() : ''
    const emailInput =
      typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
    const phoneInput =
      typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
    if (usernameInput === '' && emailInput === undefined && phoneInput === undefined) {
      throw invalid('username', 'username, email or phone is required')
    }
    if (emailInput !== undefined && phoneInput !== undefined) {
      throw new ValidationError(
        [{ field: 'email', code: 'INVALID', message: 'provide at most one of email or phone' }],
        CommonCodes.VALIDATION_FAILED
      )
    }
    let usernameNormalized: string
    if (usernameInput !== '') {
      if (!USERNAME.test(usernameInput)) throw invalid('username', 'username must be 3-64 characters')
      usernameNormalized = normalizeUsername(usernameInput)
    } else {
      usernameNormalized =
        emailInput !== undefined ? normalizeEmail(emailInput) : normalizePhone(phoneInput!)
      if (usernameNormalized.length > 128) throw invalid('email', 'email is too long')
    }
    const emailNormalized = emailInput !== undefined ? normalizeEmail(emailInput) : undefined
    const phoneNormalized = phoneInput !== undefined ? normalizePhone(phoneInput) : undefined
    const adminAttributes: { userType?: string; realm?: string } = {}
    if (this.options.realm === 'admin') {
      adminAttributes.userType =
        normalizeClassification(options.userType, 'userType') ?? ADMIN_USER_TYPE_DEFAULT
      const realm = normalizeClassification(options.realm, 'realm')
      if (realm !== undefined) adminAttributes.realm = realm
    }
    const passwordHash = await this.options.passwords.hash(input.password)
    try {
      const created = await this.db.transaction(
        identityServiceContext(this.options.applicationId, this.options.realm),
        async () => {
          if (await this.users.findOne({ usernameNormalized })) {
            throw new ConflictError(undefined, { field: 'username' })
          }
          if (emailNormalized !== undefined && (await this.users.findOne({ emailNormalized }))) {
            throw new ConflictError(undefined, { field: 'email' })
          }
          if (phoneNormalized !== undefined && (await this.users.findOne({ phoneNormalized }))) {
            throw new ConflictError(undefined, { field: 'phone' })
          }
          const user = await this.users.create({
            usernameNormalized,
            displayName:
              input.displayName?.trim() ||
              usernameInput ||
              emailNormalized ||
              phoneNormalized ||
              usernameNormalized,
            ...(emailNormalized !== undefined ? { emailNormalized } : {}),
            ...(phoneNormalized !== undefined ? { phoneNormalized } : {}),
            ...adminAttributes,
            status: 'ACTIVE',
            locale: input.locale ?? 'zh-CN',
            timezone: input.timezone ?? 'UTC',
            passwordChangeRequired: options.passwordChangeRequired === true,
            createdBy: 'system',
            updatedBy: 'system'
          })
          await this.credentials.create({
            userId: user.userId,
            type: 'password',
            identifier: usernameNormalized,
            secretHash: passwordHash.hash,
            status: 'ACTIVE'
          })
          await this.options.onAudit?.({
            action: 'REGISTER',
            success: true,
            code: 'OK',
            userId: user.userId,
            username: usernameNormalized
          })
          return toSafeUser(user, {
            verificationEnabled: this.options.verificationEnabled === true
          })
        }
      )
      return created
    } catch (error) {
      if (error instanceof ConflictError) throw error
      if (/unique|duplicate/i.test((error as Error).message)) {
        if (/email/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'email' })
        if (/phone/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'phone' })
        throw new ConflictError(undefined, { field: 'username' })
      }
      throw error
    }
  }
}
