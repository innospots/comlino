import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel } from '@comlino/base'
import { PortalUserEntity } from '@comlino/console'

/** Portal registration availability checks backed by ptl_user. */
export class PortalRegistrationRepository {
  private readonly users: BoundaryRepository<PortalUserEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(PortalUserEntity, { applicationId })
  }

  async isIdentifierTaken(input: { channel: IdentityOtpChannel; target: string }): Promise<boolean> {
    const contact = input.channel === 'email'
      ? { emailNormalized: input.target }
      : { phoneNormalized: input.target }
    if (await this.users.findOne(contact)) return true
    return (await this.users.findOne({ usernameNormalized: input.target })) !== null
  }
}
