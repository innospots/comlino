import { describe, expect, it } from 'vitest'
import type { DomainEvent, IdentityOtpSendPayload } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import type { SecurityService } from '@comlino/core/security'
import { OtpService } from '../src/identity/service/otp.service.js'
import { PasswordResetService, type PasswordResetTarget } from '../src/identity/service/password-reset.service.js'
import type { IdentityService } from '../src/identity/service/identity.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('PasswordResetService', () => {
  it('requests and confirms resets through email and phone channels', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const security = app.ctx.get('security') as SecurityService
      const otp = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const user = await (app.ctx.get('identity') as IdentityService).register({
        username: 'reset-user', email: 'reset@example.com', password: 'old password 123'
      })
      let currentHash = (await security.passwords.hash('old password 123')).hash
      let applied = 0
      const target: PasswordResetTarget = {
        findActiveUserByEmail: async (email) => (email === 'reset@example.com' ? { userId: user.id, email } : undefined),
        findActiveUserByPhone: async (phone) => (phone === '13800000002' ? { userId: user.id, phone } : undefined),
        findActiveUserById: async (userId) => (userId === user.id ? { userId, passwordHash: currentHash } : undefined),
        applyPasswordReset: async ({ passwordHash }) => {
          currentHash = passwordHash
          applied += 1
        }
      }
      const service = new PasswordResetService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target,
        passwords: security.passwords,
        db
      })
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<IdentityOtpSendPayload>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })

      await service.requestReset({ email: 'reset@example.com' })
      expect(delivered[0]?.channel).toBe('email')
      await expect(
        service.resetPassword({ email: 'reset@example.com', code: 'bad-code', newPassword: 'new password 456' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })
      await service.resetPassword({
        email: 'reset@example.com', code: delivered[0]!.code, newPassword: 'new password 456'
      })
      expect(applied).toBe(1)
      expect(await security.passwords.verify(currentHash, 'new password 456')).toBe(true)
      await expect(
        service.resetPassword({
          email: 'reset@example.com', code: delivered[0]!.code, newPassword: 'another password 789'
        })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })

      await service.requestReset({ phone: '13800000002' })
      expect(delivered[1]?.channel).toBe('sms')
      expect(delivered[1]?.code).toMatch(/^\d{6}$/)
    } finally {
      await app.stop()
    }
  })

  it('stays silent for unknown identifiers and requires exactly one identifier', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const security = app.ctx.get('security') as SecurityService
      const otp = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const service = new PasswordResetService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target: {
          findActiveUserByEmail: async () => undefined,
          findActiveUserByPhone: async () => undefined,
          findActiveUserById: async () => undefined,
          applyPasswordReset: async () => undefined
        },
        passwords: security.passwords,
        db
      })
      await expect(service.requestReset({ email: 'nobody@example.com' })).resolves.toBeUndefined()
      await expect(service.requestReset({ email: 'a@b.co', phone: '13800000000' })).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' }
      })
      await expect(service.requestReset({})).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' }
      })
    } finally {
      await app.stop()
    }
  })
})
