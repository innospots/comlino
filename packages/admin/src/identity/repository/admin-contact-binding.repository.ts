import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel } from '@comlino/base'
import type { ContactBindingTarget } from '@comlino/console'
import { AdminUserEntity } from '../domain/entity/admin-user.entity.js'

/** Admin contact-binding target backed by adm_user. */
export class AdminContactBindingRepository implements ContactBindingTarget {
  private readonly users: BoundaryRepository<AdminUserEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(AdminUserEntity, { applicationId })
  }

  async findActiveUserById(userId: string) {
    const user = await this.users.findOne({ userId, status: 'ACTIVE' })
    if (!user) return undefined
    return {
      userId: user.userId,
      ...(user.emailNormalized !== undefined ? { email: user.emailNormalized } : {}),
      ...(user.phoneNormalized !== undefined ? { phone: user.phoneNormalized } : {})
    }
  }

  async isContactTaken(input: { channel: IdentityOtpChannel; target: string; userId: string }): Promise<boolean> {
    const where = input.channel === 'email'
      ? { emailNormalized: input.target }
      : { phoneNormalized: input.target }
    const existing = await this.users.findOne(where)
    return existing !== null && existing.userId !== input.userId
  }

  async updateContact(input: { userId: string; channel: IdentityOtpChannel; target: string }): Promise<void> {
    await this.users.nativeUpdate(
      { userId: input.userId },
      input.channel === 'email' ? { emailNormalized: input.target } : { phoneNormalized: input.target }
    )
  }
}
