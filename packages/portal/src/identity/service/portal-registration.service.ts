import { BusinessError, CommonCodes, ConflictError, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import {
  ConsoleCodes,
  type IdentityAuditEvent,
  type IdentityService,
  type OtpService,
  type RegistrationInput,
  identityServiceContext,
  parseContactIdentifier
} from '@comlino/console'
import { PortalRegistrationRepository } from '../repository/portal-registration.repository.js'

export interface PortalRegistrationServiceOptions {
  applicationId: string
  db: DatabaseService
  identity: IdentityService
  otp: OtpService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal self-registration: OTP request and verified registration. */
export class PortalRegistrationService {
  private readonly repository: PortalRegistrationRepository

  constructor(private readonly options: PortalRegistrationServiceOptions) {
    this.repository = new PortalRegistrationRepository(options.db, options.applicationId)
  }

  async requestOtp(input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    const { channel, target } = parseContactIdentifier(input)
    if (await this.repository.isIdentifierTaken({ channel, target })) {
      throw new ConflictError(undefined, { field: channel === 'email' ? 'email' : 'phone' })
    }
    const sent = await this.options.otp.sendOtp({ purpose: 'register', channel, target })
    if (sent.issued) {
      await this.options.onAudit?.({
        action: 'REGISTER_OTP_SENT',
        success: true,
        code: 'OK',
        channel
      })
    }
    return { accepted: true }
  }

  async register(input: RegistrationInput & { code?: string }) {
    const emailInput = typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
    const phoneInput = typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
    if (emailInput !== undefined && phoneInput !== undefined) {
      throw new ValidationError(
        [{ field: 'email', code: 'INVALID', message: 'provide at most one of email or phone' }],
        CommonCodes.VALIDATION_FAILED
      )
    }
    let verifiedId: string | undefined
    if (this.options.verificationEnabled && (emailInput !== undefined || phoneInput !== undefined)) {
      const contact = parseContactIdentifier({
        ...(emailInput !== undefined ? { email: emailInput } : {}),
        ...(phoneInput !== undefined ? { phone: phoneInput } : {})
      })
      if (!input.code) throw new BusinessError(ConsoleCodes.OTP_REQUIRED, { field: 'code' })
      const verified = await this.options.otp.verifyOtp({
        realm: 'portal',
        purpose: 'register',
        channel: contact.channel,
        target: contact.target,
        code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
      verifiedId = verified.otpId
    }
    if (verifiedId === undefined) return this.options.identity.register(input)
    return this.options.db.transaction(
      identityServiceContext(this.options.applicationId, 'portal'),
      async () => {
        if (!(await this.options.otp.consumeOtp(verifiedId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        return this.options.identity.register(input)
      }
    )
  }
}
