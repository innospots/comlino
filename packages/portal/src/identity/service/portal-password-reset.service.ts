import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import { PasswordResetService, type IdentityAuditEvent, type OtpService } from '@comlino/console'
import { PortalPasswordResetRepository } from '../repository/portal-password-reset.repository.js'

export interface PortalPasswordResetServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  passwords: PasswordHasher
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal forgot-password service backed by ptl_* tables. */
export class PortalPasswordResetService {
  private readonly service: PasswordResetService

  constructor(options: PortalPasswordResetServiceOptions) {
    this.service = new PasswordResetService({
      applicationId: options.applicationId,
      realm: 'portal',
      otp: options.otp,
      target: new PortalPasswordResetRepository(options.db, options.applicationId),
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
