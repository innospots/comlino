import { describe, expect, it } from 'vitest'
import { OtpRepository } from '../src/identity/repository/otp.repository.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('OtpRepository', () => {
  it('inserts, queries active rows, revokes and consumes conditionally', async () => {
    const { app, db } = await startIdentityTestApp()
    try {
      const repo = new OtpRepository(db, 'identity-test-app')
      const created = await repo.insert({
        realm: 'portal',
        purpose: 'password_reset',
        channel: 'email',
        target: 'user@example.com',
        codeHash: 'hash-1',
        expiresAt: new Date(Date.now() + 60_000)
      })
      const found = await repo.findActiveByTarget({
        realm: 'portal',
        purpose: 'password_reset',
        channel: 'email',
        target: 'user@example.com'
      })
      expect(found?.otpId).toBe(created.otpId)

      const next = await repo.insert({
        realm: 'portal',
        purpose: 'password_reset',
        channel: 'email',
        target: 'user@example.com',
        codeHash: 'hash-2',
        expiresAt: new Date(Date.now() + 60_000)
      })
      expect(
        await repo.revokeActiveByTarget({
          realm: 'portal',
          purpose: 'password_reset',
          channel: 'email',
          target: 'user@example.com'
        })
      ).toBe(2)
      expect(
        await repo.findActiveByTarget({
          realm: 'portal',
          purpose: 'password_reset',
          channel: 'email',
          target: 'user@example.com'
        })
      ).toBeUndefined()

      const active = await repo.insert({
        realm: 'portal',
        purpose: 'register',
        channel: 'sms',
        target: '13800000000',
        codeHash: 'hash-3',
        expiresAt: new Date(Date.now() + 60_000)
      })
      expect(await repo.markConsumed(active.otpId, new Date())).toBe(true)
      expect(await repo.markConsumed(active.otpId, new Date())).toBe(false)
      expect(await repo.incrementAttempts(next.otpId)).toBe(1)
      await repo.markRevoked(next.otpId)
    } finally {
      await app.stop()
    }
  })
})
