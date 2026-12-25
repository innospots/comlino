import { describe, expect, it } from 'vitest'
import type { DomainEvent, IdentityOtpSendPayload } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import { OtpRepository } from '../src/identity/repository/otp.repository.js'
import { OtpService } from '../src/identity/service/otp.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('OtpService', () => {
  it('sends email and sms codes, stores only digests, and publishes events', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const otp = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const email = await otp.sendOtp({ purpose: 'register', channel: 'email', target: 'User@Example.com' })
      expect(email.issued).toBe(true)
      expect(delivered).toHaveLength(1)
      expect(delivered[0]?.target).toBe('user@example.com')
      expect(delivered[0]?.code.length).toBeGreaterThan(32)
      const repo = new OtpRepository(db, 'identity-test-app')
      const stored = await repo.findActiveByTarget({
        realm: 'portal', purpose: 'register', channel: 'email', target: 'user@example.com'
      })
      expect(stored?.codeHash).not.toBe(delivered[0]?.code)
      expect(
        await otp.sendOtp({ purpose: 'register', channel: 'email', target: 'user@example.com' })
      ).toEqual({ issued: false, reason: 'throttled' })

      const sms = await otp.sendOtp({ purpose: 'password_reset', channel: 'sms', target: '138 0000 0000' })
      expect(sms.issued).toBe(true)
      expect(delivered[1]?.code).toMatch(/^\d{6}$/)
      const summary = await otp.queryOtp({ purpose: 'register', channel: 'email', target: 'user@example.com' })
      expect(summary?.otpId).toBe(delivered[0]?.otpId)
      expect(summary).not.toHaveProperty('codeHash')
    } finally {
      await app.stop()
    }
  })

  it('verifies codes, locks after max failed attempts, consumes once and revokes active codes', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const otp = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', maxAttempts: 3, onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      await otp.sendOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', userId: 'usr_1' })
      const code = delivered[0]!.code
      for (let index = 0; index < 3; index += 1) {
        expect(
          await otp.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: 'wrong' })
        ).toBeUndefined()
      }
      expect(
        await otp.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code })
      ).toBeUndefined()

      await otp.sendOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', userId: 'usr_1' })
      const second = delivered[1]!
      expect(
        await otp.verifyOtp({ purpose: 'password_reset', channel: 'email', target: 'bind@example.com', code: second.code })
      ).toBeUndefined()
      const verified = await otp.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: second.code })
      expect(verified?.otpId).toBe(second.otpId)
      expect(await otp.consumeOtp(verified!.otpId)).toBe(true)
      expect(await otp.consumeOtp(verified!.otpId)).toBe(false)

      await otp.sendOtp({ purpose: 'password_reset', channel: 'sms', target: '13800000001', userId: 'usr_1' })
      expect(await otp.revokeActive({ purpose: 'password_reset', userId: 'usr_1' })).toBe(1)
    } finally {
      await app.stop()
    }
  })
})
