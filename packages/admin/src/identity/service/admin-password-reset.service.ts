import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import { PasswordResetService, type IdentityAuditEvent, type OtpService } from '@comlino/console'
import { AdminPasswordResetRepository } from '../repository/admin-password-reset.repository.js'

export interface AdminPasswordResetServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  passwords: PasswordHasher
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Admin forgot-password service backed by adm_* tables. */
export class AdminPasswordResetService {
  private readonly service: PasswordResetService

  constructor(options: AdminPasswordResetServiceOptions) {
    this.service = new PasswordResetService({
      applicationId: options.applicationId,
      realm: 'admin',
      otp: options.otp,
      target: new AdminPasswordResetRepository(options.db, options.applicationId),
      passwords: options.passwords,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void> {
    return this.service.requestReset(input)
  }

  resetPassword(input: { email?: string; phone?: string; code: string; newPassword: string }): Promise<void> {
    return this.service.resetPassword(input)
  }
}
