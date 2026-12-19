/**
 * Comlino HTTP adapter for the Pactor runtime.
 *
 * One Comlino-specific contract Pactor cannot guess:
 *
 * **Result envelope.** Pactor's default `createHttpHooks()` unwraps
 * `{ code, data, message }` and throws when `code !== 0`. Comlino answers with
 * `{ success, code, data, requestId }` where `code` is a **string** (`"OK"`), so
 * the default hook would throw on every successful call. This adapter encodes
 * Comlino's contract instead.
 *
 * The active tenant is **not** attached here: the server-side session carries the
 * authoritative data scope and `comlino_tenant` is only a mirror cookie written
 * by `POST /api/auth/scope`, so the browser carries the selection on every
 * request — sitemap, page and module API alike — without client bookkeeping.
 * URL query parameters never select scope.
 *
 * Unsafe requests still echo the `comlino_csrf` cookie in `x-comlino-csrf`,
 * because the session itself is a cookie.
 */
import type { PactorHttpHooks } from '@pactor-app/app'
import { withCsrfHeader } from '@comlino/ui-modules'

interface ComlinoEnvelope {
  success?: unknown
  code?: unknown
  data?: unknown
  message?: unknown
}

function isComlinoEnvelope(value: unknown): value is ComlinoEnvelope & { success: boolean } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ComlinoEnvelope).success === 'boolean'
  )
}

export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    request(config) {
      // `withCsrfHeader` reads the cookie per call: the token rotates on login.
      return withCsrfHeader(config)
    },
    response(data) {
      if (!isComlinoEnvelope(data)) return data
      if (data.success) return data.data
      const message =
        typeof data.message === 'string' && data.message.trim() ? data.message : '请求失败'
      const code = typeof data.code === 'string' ? data.code : 'UNKNOWN'
      throw new Error(`${message} (${code})`)
    }
  }
}
