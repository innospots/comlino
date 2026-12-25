import { randomInt, randomUUID } from 'node:crypto'
import type {
  DomainEvent,
  IdentityOtpChannel,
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
  onDeliveryError?: (error: unknown, info: { otpId?: string; purpose: IdentityOtpPurpose; channel: IdentityOtpChannel }) => void
}

function normalizeTarget(channel: IdentityOtpChannel, target: string): string {
  return channel === 'email' ? normalizeEmail(target) : normalizePhone(target)
}

function smsCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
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
    let code: string
    let codeHash: string
    let expiresAt: Date
    if (input.channel === 'email') {
      const pair = this.tokens.createToken(this.ttlMs, now)
      code = pair.token
      codeHash = pair.digest
      expiresAt = pair.expiresAt
    } else {
      code = smsCode()
      codeHash = this.tokens.digestToken(code)
      expiresAt = new Date(now.getTime() + this.ttlMs)
    }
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
