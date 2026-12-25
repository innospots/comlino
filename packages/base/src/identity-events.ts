export const IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'

export type IdentityOtpRealm = 'portal' | 'admin'
export type IdentityOtpChannel = 'email' | 'sms'
export type IdentityOtpPurpose = 'password_reset' | 'register' | 'bind_email' | 'bind_phone'

/** 验证码下发事件载荷；明文 code 只经事件交给外部下发监听器。 */
export interface IdentityOtpSendPayload {
  otpId: string
  applicationId: string
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  /** 规范化后的目标地址：邮箱或手机号 */
  target: string
  /** 明文验证码；监听器不得记录到日志 */
  code: string
  expiresAt: Date
}
