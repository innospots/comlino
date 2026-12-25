import { describe, expect, it } from 'vitest'
import type { IdentityService } from '../src/identity/service/identity.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('IdentityService base extensions', () => {
  it('supports email and phone account identifiers with login normalization', async () => {
    const { app } = await startIdentityTestApp({ otp: { enabled: true } })
    try {
      const identity = app.ctx.get('identity') as IdentityService
      expect(app.ctx.get('identityOtp')).toBeDefined()
      const byEmail = await identity.register({ email: 'Email.User@Example.com', password: 'correct horse battery' })
      expect(byEmail.username).toBe('email.user@example.com')
      expect(byEmail.contactBindingRequired).toBe(true)
      const byPhone = await identity.register({ phone: '138 0000 0001', password: 'correct horse battery' })
      expect(byPhone.username).toBe('13800000001')
      expect(byPhone.phone).toBe('13800000001')
      expect((await identity.login({ username: 'email.user@example.com', password: 'correct horse battery' })).user.id).toBe(byEmail.id)
      expect((await identity.login({ username: '138 0000 0001', password: 'correct horse battery' })).user.id).toBe(byPhone.id)
    } finally {
      await app.stop()
    }
  })

  it('rejects conflicting email/phone and invalid identifier counts', async () => {
    const { app } = await startIdentityTestApp()
    try {
      const identity = app.ctx.get('identity') as IdentityService
      await identity.register({ username: 'alice', email: 'alice@example.com', password: 'correct horse battery' })
      await expect(
        identity.register({ username: 'bob', email: 'alice@example.com', password: 'correct horse battery' })
      ).rejects.toMatchObject({ args: { field: 'email' } })
      await expect(
        identity.register({ email: 'a@b.co', phone: '13800000000', password: 'correct horse battery' })
      ).rejects.toMatchObject({ status: { code: 'COMMON.VALIDATION_FAILED' } })
      await expect(identity.register({ password: 'correct horse battery' })).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' }
      })
    } finally {
      await app.stop()
    }
  })
})
