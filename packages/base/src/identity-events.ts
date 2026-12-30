export const IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'

export type IdentityOtpRealm = 'portal' | 'admin'
export type IdentityOtpChannel = 'email' | 'sms'
export type IdentityOtpPurpose = 'password_reset' | 'register' | 'bind_email' | 'bind_phone'

/** 支持的验证码规格：数字、易混淆字符规避的大写字母数字、以及长 token。 */
export const IDENTITY_OTP_CODE_FORMATS = [
  'numeric-4',
  'numeric-6',
  'numeric-8',
  'alphanumeric-6',
  'alphanumeric-8',
  'token'
] as const
export type IdentityOtpCodeFormat = (typeof IDENTITY_OTP_CODE_FORMATS)[number]

/** 按用途覆盖验证码规格；未配置时由服务按渠道与用途选择默认规格。 */
export type IdentityOtpCodeFormatOverrides = Partial<
  Record<IdentityOtpPurpose, IdentityOtpCodeFormat>
>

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
