import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'
import type { EventBus } from '@comlino/core/events'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('portal identity OTP endpoints', () => {
  it('registers, binds and resets through public/authenticated HTTP endpoints', async () => {
    const { app, server, events } = await startIdentityTestApp({ otp: { enabled: true } })
    try {
      const delivered: IdentityOtpSendPayload[] = []
      ;(events as EventBus).subscribe<IdentityOtpSendPayload>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const otp = await server.inject({ method: 'POST', url: '/api/auth/register/otp', payload: { email: 'http@example.com' } })
      expect(otp.statusCode).toBe(200)
      expect(otp.json().data).toEqual({ accepted: true })
      expect(delivered[0]?.purpose).toBe('register')

      const missing = await server.inject({
        method: 'POST', url: '/api/auth/register',
        payload: { email: 'http@example.com', password: 'correct horse battery' }
      })
      expect(missing.statusCode).toBe(400)
      expect(missing.json().code).toBe('CONSOLE.OTP_REQUIRED')

      const registered = await server.inject({
        method: 'POST', url: '/api/auth/register',
        payload: { email: 'http@example.com', password: 'correct horse battery', code: delivered[0]!.code }
      })
      expect(registered.statusCode).toBe(201)
      expect(registered.json().data.contactBindingRequired).toBe(true)

      const login = await server.inject({
        method: 'POST', url: '/api/auth/login',
        payload: { username: 'http@example.com', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string

      const anonymous = await server.inject({ method: 'POST', url: '/api/auth/contact/otp', payload: { phone: '13800000020' } })
      expect(anonymous.statusCode).toBe(401)

      const bindOtp = await server.inject({
        method: 'POST', url: '/api/auth/contact/otp',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '138 0000 0020' }
      })
      expect(bindOtp.statusCode).toBe(200)
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.purpose).toBe('bind_phone')
      const bound = await server.inject({
        method: 'POST', url: '/api/auth/contact/bind',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '138 0000 0020', code: bindEvent.code }
      })
      expect(bound.statusCode).toBe(200)
      expect(bound.json().data).toEqual({ bound: true })

      const forgotUnknown = await server.inject({
        method: 'POST', url: '/api/auth/password/forgot', payload: { email: 'nobody@example.com' }
      })
      expect(forgotUnknown.statusCode).toBe(200)
      const forgot = await server.inject({
        method: 'POST', url: '/api/auth/password/forgot', payload: { phone: '13800000020' }
      })
      expect(forgot.statusCode).toBe(200)
      const resetEvent = delivered.at(-1)!
      expect(resetEvent.purpose).toBe('password_reset')
      expect(resetEvent.channel).toBe('sms')
      const reset = await server.inject({
        method: 'POST', url: '/api/auth/password/reset',
        payload: { phone: '13800000020', code: resetEvent.code, newPassword: 'new password 456' }
      })
      expect(reset.statusCode).toBe(200)
      expect(reset.json().data).toEqual({ reset: true })
      expect(
        (await server.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${token}` } })).statusCode
      ).toBe(401)
      expect(
        (await server.inject({
          method: 'POST', url: '/api/auth/login',
          payload: { username: 'http@example.com', password: 'new password 456' }
        })).statusCode
      ).toBe(200)
    } finally {
      await app.stop()
    }
  })
})
