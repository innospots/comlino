import { describe, expect, it } from 'vitest'
import { ConsoleCodes, CONSOLE_MESSAGES } from '../src/shared/domain/constant/console.constants.js'
import { loginIdentifiers, parseContactIdentifier } from '../src/identity/domain/constant/identity.constants.js'

describe('contact identifier helpers', () => {
  it('normalizes email and phone into one channel + target', () => {
    expect(parseContactIdentifier({ email: ' User@Example.COM ' })).toEqual({
      channel: 'email',
      target: 'user@example.com'
    })
    expect(parseContactIdentifier({ phone: ' +86 138-0000-0000 ' })).toEqual({
      channel: 'sms',
      target: '+8613800000000'
    })
  })

  it('requires exactly one of email or phone', () => {
    expect(() => parseContactIdentifier({})).toThrow()
    expect(() => parseContactIdentifier({ email: 'a@b.co', phone: '13800000000' })).toThrow()
    expect(() => parseContactIdentifier({ phone: 'abc' })).toThrow()
  })

  it('builds de-duplicated login identifier candidates', () => {
    expect(loginIdentifiers(' User@Example.COM ')).toEqual(['user@example.com'])
    expect(loginIdentifiers(' +86 138-0000-0000 ')).toEqual(['+86 138-0000-0000', '+8613800000000'])
  })

  it('defines generic OTP error codes and messages', () => {
    expect(ConsoleCodes.OTP_REQUIRED.httpStatus).toBe(400)
    expect(ConsoleCodes.OTP_INVALID.httpStatus).toBe(400)
    expect(CONSOLE_MESSAGES['zh-CN']?.['console.otpRequired']).toBe('请先完成验证码校验')
    expect(CONSOLE_MESSAGES['en-US']?.['console.otpInvalid']).toBe(
      'The verification code is invalid or has expired'
    )
  })
})
