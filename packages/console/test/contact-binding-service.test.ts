import { describe, expect, it } from 'vitest'
import type { DomainEvent, IdentityOtpSendPayload, Principal } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import { OtpService } from '../src/identity/service/otp.service.js'
import { ContactBindingService, type ContactBindingTarget } from '../src/identity/service/contact-binding.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

const principal: Principal = { id: 'usr_1', kind: 'user', realm: 'portal' }

describe('ContactBindingService', () => {
  it('requires a valid code when verification is enabled and updates the contact', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const otp = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const user: { userId: string; email?: string; phone?: string } = { userId: 'usr_1' }
      const target: ContactBindingTarget = {
        findActiveUserById: async (userId) => (userId === 'usr_1' ? { ...user } : undefined),
        isContactTaken: async () => false,
        updateContact: async ({ channel, target: value }) => {
          if (channel === 'email') user.email = value
          else user.phone = value
        }
      }
      const service = new ContactBindingService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target,
        verificationEnabled: true,
        db
      })
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<IdentityOtpSendPayload>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      await service.sendCode(principal, { email: 'bind@example.com' })
      expect(delivered[0]?.purpose).toBe('bind_email')
      await expect(service.bind(principal, { email: 'bind@example.com' })).rejects.toMatchObject({
        status: { code: 'CONSOLE.OTP_REQUIRED' }
      })
      await expect(
        service.bind(principal, { email: 'bind@example.com', code: 'wrong' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })
      expect(await service.bind(principal, { email: 'bind@example.com', code: delivered[0]!.code })).toEqual({ bound: true })
      expect(user.email).toBe('bind@example.com')
    } finally {
      await app.stop()
    }
  })

  it('allows binding without code when verification is disabled', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const otp = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const user: { userId: string; phone?: string } = { userId: 'usr_1' }
      const service = new ContactBindingService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target: {
          findActiveUserById: async () => ({ userId: 'usr_1', ...(user.phone ? { phone: user.phone } : {}) }),
          isContactTaken: async () => false,
          updateContact: async ({ target }) => {
            user.phone = target
          }
        },
        verificationEnabled: false,
        db
      })
      expect(await service.bind(principal, { phone: '13800000004' })).toEqual({ bound: true })
      expect(user.phone).toBe('13800000004')
    } finally {
      await app.stop()
    }
  })
})
