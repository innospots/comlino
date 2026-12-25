import type { FilterQuery } from '@mikro-orm/core'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel, IdentityOtpPurpose, IdentityOtpRealm } from '@comlino/base'
import { OtpEntity } from '../domain/entity/otp.entity.js'

export interface NewOtpRecord {
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  userId?: string
  codeHash: string
  expiresAt: Date
}

export interface OtpTargetFilter {
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
}

/** Persistence boundary for the shared cm_otp table. */
export class OtpRepository {
  private readonly repository: BoundaryRepository<OtpEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.repository = db.boundaryRepository(OtpEntity, { applicationId })
  }

  async insert(input: NewOtpRecord): Promise<OtpEntity> {
    return this.repository.create({
      realm: input.realm,
      purpose: input.purpose,
      channel: input.channel,
      target: input.target,
      ...(input.userId !== undefined ? { userId: input.userId } : {}),
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
      status: 'ACTIVE',
      attempts: 0
    })
  }

  async findActiveByTarget(filter: OtpTargetFilter): Promise<OtpEntity | undefined> {
    const where: FilterQuery<OtpEntity> = {
      realm: filter.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target: filter.target,
      status: 'ACTIVE'
    }
    return (await this.repository.find(where, { orderBy: { createdAt: 'desc' }, limit: 1 }))[0]
  }

  async revokeActiveByTarget(filter: OtpTargetFilter): Promise<number> {
    const where: FilterQuery<OtpEntity> = {
      realm: filter.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target: filter.target,
      status: 'ACTIVE'
    }
    return this.repository.nativeUpdate(where, { status: 'REVOKED' })
  }

  async revokeActiveByUser(filter: {
    realm: IdentityOtpRealm
    purpose: IdentityOtpPurpose
    userId: string
  }): Promise<number> {
    const where: FilterQuery<OtpEntity> = {
      realm: filter.realm,
      purpose: filter.purpose,
      userId: filter.userId,
      status: 'ACTIVE'
    }
    return this.repository.nativeUpdate(where, { status: 'REVOKED' })
  }

  async markConsumed(otpId: string, now: Date): Promise<boolean> {
    const where: FilterQuery<OtpEntity> = { otpId, status: 'ACTIVE' }
    return (await this.repository.nativeUpdate(where, { status: 'CONSUMED', consumedAt: now })) > 0
  }

  async incrementAttempts(otpId: string): Promise<number> {
    const row = await this.repository.findOne({ otpId } as FilterQuery<OtpEntity>)
    if (!row) return 0
    const next = row.attempts + 1
    await this.repository.nativeUpdate({ otpId } as FilterQuery<OtpEntity>, { attempts: next })
    return next
  }

  async markRevoked(otpId: string): Promise<void> {
    await this.repository.nativeUpdate({ otpId } as FilterQuery<OtpEntity>, { status: 'REVOKED' })
  }
}
