import { BusinessError, CommonCodes, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import { ConsoleCodes } from '../../shared/domain/constant/console.constants.js'
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpService } from './otp.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface PasswordResetTarget {
  findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined>
  findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined>
  findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined>
  applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void>
}

export interface PasswordResetServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  otp: OtpService
  target: PasswordResetTarget
  passwords: PasswordHasher
  db: DatabaseService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Forgot-password flow: request a code and confirm the new password. */
export class PasswordResetService {
  constructor(private readonly options: PasswordResetServiceOptions) {}

  async requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void> {
    const { channel, target } = parseContactIdentifier(input)
    const user =
      channel === 'email'
        ? await this.options.target.findActiveUserByEmail(target)
        : await this.options.target.findActiveUserByPhone(target)
    if (!user) return
    const sent = await this.options.otp.sendOtp({
      purpose: 'password_reset',
      channel,
      target,
      userId: user.userId
    })
    if (!sent.issued) return
    await this.options.onAudit?.({
      action: 'PASSWORD_RESET_REQUESTED',
      success: true,
      code: 'OK',
      userId: user.userId,
      channel,
      ...(input.ip !== undefined ? { ip: input.ip } : {}),
      ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {})
    })
  }

  async resetPassword(input: {
    email?: string
    phone?: string
    code: string
    newPassword: string
  }): Promise<void> {
    const { channel, target } = parseContactIdentifier(input)
    if (
      typeof input.newPassword !== 'string' ||
      input.newPassword.length < 8 ||
      input.newPassword.length > 128
    ) {
      throw new ValidationError(
        [{ field: 'newPassword', code: 'INVALID', message: 'password must be 8-128 characters' }],
        CommonCodes.VALIDATION_FAILED
      )
    }
    const verified = await this.options.otp.verifyOtp({
      realm: this.options.realm,
      purpose: 'password_reset',
      channel,
      target,
      code: input.code
    })
    if (!verified?.userId) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    const user = await this.options.target.findActiveUserById(verified.userId)
    if (!user) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    if (await this.options.passwords.verify(user.passwordHash, input.newPassword)) {
      throw new BusinessError(ConsoleCodes.PASSWORD_UNCHANGED, { field: 'newPassword' })
    }
    const hash = await this.options.passwords.hash(input.newPassword)
    await this.options.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => {
        if (!(await this.options.otp.consumeOtp(verified.otpId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        await this.options.target.applyPasswordReset({ userId: user.userId, passwordHash: hash.hash })
        await this.options.otp.revokeActive({
          realm: this.options.realm,
          purpose: 'password_reset',
          userId: user.userId
        })
        await this.options.onAudit?.({
          action: 'PASSWORD_RESET_COMPLETED',
          success: true,
          code: 'OK',
          userId: user.userId,
          actorId: user.userId,
          targetId: user.userId,
          channel
        })
      }
    )
  }
}
