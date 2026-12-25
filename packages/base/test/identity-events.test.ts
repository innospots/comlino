import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'

describe('identity OTP event contract', () => {
  it('exposes the stable event type and payload shape', () => {
    expect(IDENTITY_OTP_SEND_EVENT).toBe('identity.otp.send')
    const payload: IdentityOtpSendPayload = {
      otpId: 'otp_test',
      applicationId: 'app',
      realm: 'portal',
      purpose: 'register',
      channel: 'email',
      target: 'user@example.com',
      code: '123456',
      expiresAt: new Date(0)
    }
    expect(payload.channel).toBe('email')
    expect(payload.purpose).toBe('register')
  })
})
