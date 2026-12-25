import {
  BusinessError,
  ConflictError,
  NotFoundError,
  type IdentityOtpChannel,
  type Principal
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ConsoleCodes } from '../../shared/domain/constant/console.constants.js'
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpService, VerifiedOtp } from './otp.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface ContactBindingTarget {
  findActiveUserById(userId: string): Promise<{ userId: string; email?: string; phone?: string } | undefined>
  isContactTaken(input: { channel: IdentityOtpChannel; target: string; userId: string }): Promise<boolean>
  updateContact(input: { userId: string; channel: IdentityOtpChannel; target: string }): Promise<void>
}

export interface ContactBindingServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  otp: OtpService
  target: ContactBindingTarget
  verificationEnabled: boolean
  db: DatabaseService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

function bindPurpose(channel: IdentityOtpChannel): 'bind_email' | 'bind_phone' {
  return channel === 'email' ? 'bind_email' : 'bind_phone'
}

/** Contact binding flow: send a verification code and bind after verification. */
export class ContactBindingService {
  constructor(private readonly options: ContactBindingServiceOptions) {}

  async sendCode(principal: Principal, input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    const { channel, target } = parseContactIdentifier(input)
    const user = await this.options.target.findActiveUserById(principal.id)
    if (!user) throw new NotFoundError()
    const field = channel === 'email' ? 'email' : 'phone'
    if ((channel === 'email' ? user.email : user.phone) === target) return { accepted: true }
    if (await this.options.target.isContactTaken({ channel, target, userId: principal.id })) {
      throw new ConflictError(undefined, { field })
    }
    const sent = await this.options.otp.sendOtp({
      purpose: bindPurpose(channel),
      channel,
      target,
      userId: principal.id
    })
    if (sent.issued) {
      await this.options.onAudit?.({
        action: 'CONTACT_OTP_SENT',
        success: true,
        code: 'OK',
        userId: principal.id,
        channel
      })
    }
    return { accepted: true }
  }

  async bind(
    principal: Principal,
    input: { email?: string; phone?: string; code?: string }
  ): Promise<{ bound: true }> {
    const { channel, target } = parseContactIdentifier(input)
    const field = channel === 'email' ? 'email' : 'phone'
    const user = await this.options.target.findActiveUserById(principal.id)
    if (!user) throw new NotFoundError()
    if (await this.options.target.isContactTaken({ channel, target, userId: principal.id })) {
      throw new ConflictError(undefined, { field })
    }
    const purpose = bindPurpose(channel)
    let verified: VerifiedOtp | undefined
    if (this.options.verificationEnabled) {
      if (!input.code) throw new BusinessError(ConsoleCodes.OTP_REQUIRED, { field: 'code' })
      verified = await this.options.otp.verifyOtp({
        realm: this.options.realm, purpose, channel, target, code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    } else if (input.code) {
      verified = await this.options.otp.verifyOtp({
        realm: this.options.realm, purpose, channel, target, code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    }
    await this.options.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => {
        if (verified && !(await this.options.otp.consumeOtp(verified.otpId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        await this.options.target.updateContact({ userId: principal.id, channel, target })
        await this.options.onAudit?.({
          action: channel === 'email' ? 'EMAIL_BOUND' : 'PHONE_BOUND',
          success: true,
          code: 'OK',
          userId: principal.id,
          actorId: principal.id,
          targetId: principal.id,
          channel
        })
      }
    )
    return { bound: true }
  }
}
