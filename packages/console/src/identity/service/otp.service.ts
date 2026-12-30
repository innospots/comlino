import { randomInt, randomUUID } from 'node:crypto'
import type {
  DomainEvent,
  IdentityOtpChannel,
  IdentityOtpCodeFormat,
  IdentityOtpCodeFormatOverrides,
  IdentityOtpPurpose,
  IdentityOtpRealm,
  IdentityOtpSendPayload
} from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { TokenService } from '@comlino/core/security'
import { MAX_OTP_ATTEMPTS, OTP_RESEND_INTERVAL_MS, normalizeEmail, normalizePhone } from '../domain/constant/identity.constants.js'
import { OtpRepository } from '../repository/otp.repository.js'
import { identityServiceContext } from './identity-service-context.js'

export interface SendOtpInput {
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  userId?: string
  correlationId?: string
}

export type SendOtpResult =
  | { issued: true; otpId: string; expiresAt: Date }
  | { issued: false; reason: 'throttled' }

export interface VerifyOtpInput {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  code: string
}

export interface VerifiedOtp {
  otpId: string
  userId?: string
  target: string
  expiresAt: Date
}

export interface OtpQuery {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
}

export interface OtpSummary {
  otpId: string
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  status: 'ACTIVE' | 'CONSUMED' | 'REVOKED'
  attempts: number
  expiresAt: Date
  createdAt: Date
}

export interface RevokeActiveInput {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel?: IdentityOtpChannel
  target?: string
  userId?: string
}

export interface OtpServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  /** Defaults to 15 minutes. */
  ttlMs?: number
  /** Defaults to 60 seconds. */
  resendIntervalMs?: number
  /** Defaults to 5. */
  maxAttempts?: number
  /** 默认验证码规格；未配置时普通 OTP 为 numeric-6，邮件密码重置链接保持 token。 */
  codeFormat?: IdentityOtpCodeFormat
  /** 按用途覆盖验证码规格（优先级高于 codeFormat 与内置默认）。 */
  codeFormats?: IdentityOtpCodeFormatOverrides
  onDeliveryError?: (error: unknown, info: { otpId?: string; purpose: IdentityOtpPurpose; channel: IdentityOtpChannel }) => void
}

const DEFAULT_OTP_CODE_FORMAT: IdentityOtpCodeFormat = 'numeric-6'

/** 去掉易混淆字符 0/O/1/I 的常见大写字母数字验证码字符集。 */
const ALPHANUMERIC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

const FORMAT_SPECS: Record<
  Exclude<IdentityOtpCodeFormat, 'token'>,
  { charset: 'numeric' | 'alphanumeric'; length: number }
> = {
  'numeric-4': { charset: 'numeric', length: 4 },
  'numeric-6': { charset: 'numeric', length: 6 },
  'numeric-8': { charset: 'numeric', length: 8 },
  'alphanumeric-6': { charset: 'alphanumeric', length: 6 },
  'alphanumeric-8': { charset: 'alphanumeric', length: 8 }
}

function normalizeTarget(channel: IdentityOtpChannel, target: string): string {
  return channel === 'email' ? normalizeEmail(target) : normalizePhone(target)
}

function numericCode(length: number): string {
  return String(randomInt(0, 10 ** length)).padStart(length, '0')
}

function alphanumericCode(length: number): string {
  let code = ''
  for (let index = 0; index < length; index += 1) {
    code += ALPHANUMERIC_ALPHABET[randomInt(0, ALPHANUMERIC_ALPHABET.length)]
  }
  return code
}

/** Dedicated generic OTP service: send/query/verify/consume/revoke. Not part of IdentityService. */
export class OtpService {
  private readonly repository: OtpRepository

  constructor(
    private readonly options: OtpServiceOptions,
    private readonly db: DatabaseService,
    private readonly tokens: TokenService,
    private readonly events: EventBus
  ) {
    this.repository = new OtpRepository(db, options.applicationId)
  }

  private get ttlMs(): number {
    return this.options.ttlMs ?? 15 * 60 * 1000
  }

  private get resendIntervalMs(): number {
    return this.options.resendIntervalMs ?? OTP_RESEND_INTERVAL_MS
  }

  private get maxAttempts(): number {
    return this.options.maxAttempts ?? MAX_OTP_ATTEMPTS
  }

  private resolveCodeFormat(input: SendOtpInput): IdentityOtpCodeFormat {
    const purposeOverride = this.options.codeFormats?.[input.purpose]
    if (purposeOverride !== undefined) return purposeOverride
    if (input.channel === 'email' && input.purpose === 'password_reset') return 'token'
    return this.options.codeFormat ?? DEFAULT_OTP_CODE_FORMAT
  }

  private generateCode(
    format: IdentityOtpCodeFormat,
    now: Date
  ): { code: string; codeHash: string; expiresAt: Date } {
    if (format === 'token') {
      const pair = this.tokens.createToken(this.ttlMs, now)
      return { code: pair.token, codeHash: pair.digest, expiresAt: pair.expiresAt }
    }
    const spec = FORMAT_SPECS[format]
    const code =
      spec.charset === 'numeric' ? numericCode(spec.length) : alphanumericCode(spec.length)
    return {
      code,
      codeHash: this.tokens.digestToken(code),
      expiresAt: new Date(now.getTime() + this.ttlMs)
    }
  }

  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    const target = normalizeTarget(input.channel, input.target)
    const realm = this.options.realm
    const recent = await this.repository.findActiveByTarget({
      realm, purpose: input.purpose, channel: input.channel, target
    })
    if (recent && recent.createdAt.getTime() + this.resendIntervalMs > Date.now()) {
      return { issued: false, reason: 'throttled' }
    }
    const now = new Date()
    const { code, codeHash, expiresAt } = this.generateCode(this.resolveCodeFormat(input), now)
    const created = await this.db.transaction(identityServiceContext(this.options.applicationId, realm), async () => {
      await this.repository.revokeActiveByTarget({
        realm, purpose: input.purpose, channel: input.channel, target
      })
      const row = await this.repository.insert({
        realm,
        purpose: input.purpose,
        channel: input.channel,
        target,
        ...(input.userId !== undefined ? { userId: input.userId } : {}),
        codeHash,
        expiresAt
      })
      return { otpId: row.otpId, expiresAt: row.expiresAt }
    })
    const event: DomainEvent<IdentityOtpSendPayload> = {
      id: randomUUID(),
      type: IDENTITY_OTP_SEND_EVENT,
      version: 1,
      occurredAt: new Date(),
      applicationId: this.options.applicationId,
      scope: { type: 'system' },
      actor: { id: 'system', kind: 'system', purpose: 'identity' },
      correlationId: input.correlationId ?? randomUUID(),
      payload: {
        otpId: created.otpId,
        applicationId: this.options.applicationId,
        realm,
        purpose: input.purpose,
        channel: input.channel,
        target,
        code,
        expiresAt: created.expiresAt
      }
    }
    try {
      if (this.events.listenerCount(IDENTITY_OTP_SEND_EVENT) === 0) {
        console.warn('[identity.otp.send] no event listener registered')
      }
      await this.events.publish(event)
    } catch (error) {
      this.options.onDeliveryError?.(error, { otpId: created.otpId, purpose: input.purpose, channel: input.channel })
    }
    return { issued: true, otpId: created.otpId, expiresAt: created.expiresAt }
  }

  async queryOtp(filter: OtpQuery): Promise<OtpSummary | undefined> {
    const row = await this.repository.findActiveByTarget({
      realm: filter.realm ?? this.options.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target: normalizeTarget(filter.channel, filter.target)
    })
    if (!row) return undefined
    return {
      otpId: row.otpId,
      realm: row.realm,
      purpose: row.purpose,
      channel: row.channel,
      target: row.target,
      status: row.status,
      attempts: row.attempts,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt
    }
  }

  async verifyOtp(input: VerifyOtpInput): Promise<VerifiedOtp | undefined> {
    const realm = input.realm ?? this.options.realm
    const target = normalizeTarget(input.channel, input.target)
    const row = await this.repository.findActiveByTarget({
      realm, purpose: input.purpose, channel: input.channel, target
    })
    if (!row) return undefined
    if (row.expiresAt.getTime() <= Date.now() || row.attempts >= this.maxAttempts) return undefined
    if (!this.tokens.verifyToken(input.code, row.codeHash)) {
      const attempts = await this.repository.incrementAttempts(row.otpId)
      if (attempts >= this.maxAttempts) await this.repository.markRevoked(row.otpId)
      return undefined
    }
    return {
      otpId: row.otpId,
      ...(row.userId !== undefined ? { userId: row.userId } : {}),
      target: row.target,
      expiresAt: row.expiresAt
    }
  }

  async consumeOtp(otpId: string): Promise<boolean> {
    return this.repository.markConsumed(otpId, new Date())
  }

  async verifyAndConsumeOtp(input: VerifyOtpInput): Promise<VerifiedOtp | undefined> {
    const verified = await this.verifyOtp(input)
    if (!verified) return undefined
    return this.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => ((await this.consumeOtp(verified.otpId)) ? verified : undefined)
    )
  }

  async revokeActive(input: RevokeActiveInput): Promise<number> {
    const realm = input.realm ?? this.options.realm
    if (input.userId !== undefined) {
      return this.repository.revokeActiveByUser({ realm, purpose: input.purpose, userId: input.userId })
    }
    if (input.channel === undefined || input.target === undefined) {
      throw new Error('revokeActive requires userId or channel + target')
    }
    return this.repository.revokeActiveByTarget({
      realm,
      purpose: input.purpose,
      channel: input.channel,
      target: normalizeTarget(input.channel, input.target)
    })
  }
}
