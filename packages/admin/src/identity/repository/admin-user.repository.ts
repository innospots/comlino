import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import { AdminUserEntity } from '../domain/entity/admin-user.entity.js'

/** Admin user persistence queries for the adm_user table. */
export class AdminUserRepository {
  private readonly users: BoundaryRepository<AdminUserEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(AdminUserEntity, { applicationId })
  }

  async findByUsername(usernameNormalized: string): Promise<AdminUserEntity | undefined> {
    const user = await this.users.findOne({ usernameNormalized })
    return user ?? undefined
  }

  async findById(userId: string): Promise<AdminUserEntity | undefined> {
    const user = await this.users.findOne({ userId })
    return user ?? undefined
  }
}
