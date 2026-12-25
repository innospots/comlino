import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ContactBindingService, type IdentityAuditEvent, type OtpService } from '@comlino/console'
import { PortalContactBindingRepository } from '../repository/portal-contact-binding.repository.js'

export interface PortalContactBindingServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal contact binding service backed by ptl_user. */
export class PortalContactBindingService {
  private readonly service: ContactBindingService

  constructor(options: PortalContactBindingServiceOptions) {
    this.service = new ContactBindingService({
      applicationId: options.applicationId,
      realm: 'portal',
      otp: options.otp,
      target: new PortalContactBindingRepository(options.db, options.applicationId),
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
