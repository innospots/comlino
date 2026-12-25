import { NotFoundError } from '@comlino/base'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { PasswordResetTarget } from '@comlino/console'
import { AdminCredentialEntity } from '../domain/entity/admin-credential.entity.js'
import { AdminSessionEntity } from '../domain/entity/admin-session.entity.js'
import { AdminUserEntity } from '../domain/entity/admin-user.entity.js'

/** Admin realm password reset target backed by adm_* tables. */
export class AdminPasswordResetRepository implements PasswordResetTarget {
  private readonly users: BoundaryRepository<AdminUserEntity>
  private readonly credentials: BoundaryRepository<AdminCredentialEntity>
  private readonly sessions: BoundaryRepository<AdminSessionEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(AdminUserEntity, { applicationId })
    this.credentials = db.boundaryRepository(AdminCredentialEntity, { applicationId })
    this.sessions = db.boundaryRepository(AdminSessionEntity, {})
  }

  async findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined> {
    const user = await this.users.findOne({ emailNormalized: email, status: 'ACTIVE' })
    if (!user) return undefined
    const credential = await this.credentials.findOne({ userId: user.userId, type: 'password', status: 'ACTIVE' })
    return credential ? { userId: user.userId, email } : undefined
  }

  async findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined> {
    const user = await this.users.findOne({ phoneNormalized: phone, status: 'ACTIVE' })
    if (!user) return undefined
    const credential = await this.credentials.findOne({ userId: user.userId, type: 'password', status: 'ACTIVE' })
    return credential ? { userId: user.userId, phone } : undefined
  }

  async findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined> {
    const user = await this.users.findOne({ userId, status: 'ACTIVE' })
    if (!user) return undefined
    const credential = await this.credentials.findOne({ userId, type: 'password', status: 'ACTIVE' })
    return credential ? { userId, passwordHash: credential.secretHash } : undefined
  }

  async applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void> {
    const credential = await this.credentials.findOne({ userId: input.userId, type: 'password' })
    if (!credential) throw new NotFoundError()
    await this.credentials.nativeUpdate(
      { credentialId: credential.credentialId },
      { secretHash: input.passwordHash, expiresAt: null }
    )
    await this.users.nativeUpdate({ userId: input.userId }, { passwordChangeRequired: false })
    await this.sessions.nativeUpdate({ userId: input.userId, revokedAt: null }, { revokedAt: new Date() })
  }
}
