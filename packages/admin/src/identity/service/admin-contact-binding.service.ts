import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ContactBindingService, type IdentityAuditEvent, type OtpService } from '@comlino/console'
import { AdminContactBindingRepository } from '../repository/admin-contact-binding.repository.js'

export interface AdminContactBindingServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Admin contact binding service backed by adm_user. */
export class AdminContactBindingService {
  private readonly service: ContactBindingService

  constructor(options: AdminContactBindingServiceOptions) {
    this.service = new ContactBindingService({
      applicationId: options.applicationId,
      realm: 'admin',
      otp: options.otp,
      target: new AdminContactBindingRepository(options.db, options.applicationId),
      verificationEnabled: options.verificationEnabled,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  sendCode(principal: Principal, input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    return this.service.sendCode(principal, input)
  }

  bind(
    principal: Principal,
    input: { email?: string; phone?: string; code?: string }
  ): Promise<{ bound: true }> {
    return this.service.bind(principal, input)
  }
}
