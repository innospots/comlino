import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { EventBus } from '@comlino/core/events'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'

export interface OtpLogListenerOptions {
  /** Base URL used to build the demo password-reset link. */
  baseUrl: string
  /** Realm-specific password reset page path. */
  resetPath: string
}

/**
 * Demo-only OTP listener: prints verification codes and reset links to the
 * server log so the example can run without a real mail/SMS provider.
 */
export function createOtpLogListenerComponent(options: OtpLogListenerOptions): ComlinoComponentDefinition {
  return {
    id: 'example.otp-log-listener',
    inject: ['domainEvents'],
    apply(ctx) {
      const bus = ctx.get('domainEvents') as EventBus
      return bus.subscribe<IdentityOtpSendPayload>(
        IDENTITY_OTP_SEND_EVENT,
        (event) => {
          const payload = event.payload
          const resetLink =
            payload.channel === 'email' && payload.purpose === 'password_reset'
              ? `${options.baseUrl}${options.resetPath}?email=${encodeURIComponent(payload.target)}&code=${encodeURIComponent(payload.code)}`
              : undefined
          console.log(
            `[otp-demo] realm=${payload.realm} purpose=${payload.purpose} channel=${payload.channel} target=${payload.target} code=${payload.code}${resetLink ? ` resetLink=${resetLink}` : ''}`
          )
        },
        'example.otp-log-listener'
      )
    }
  }
}
