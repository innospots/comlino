/**
 * Comlino HTTP adapter for the Pactor runtime.
 *
 * Two Comlino-specific contracts Pactor cannot guess:
 *
 * 1. **Result envelope.** Pactor's default `createHttpHooks()` unwraps
 *    `{ code, data, message }` and throws when `code !== 0`. Comlino answers with
 *    `{ success, code, data, requestId }` where `code` is a **string** (`"OK"`),
 *    so the default hook would throw on every successful call.
 *
 * 2. **CSRF.** Requests authenticate with the session cookie, so an unsafe one
 *    must echo the `comlino_csrf` cookie in `x-comlino-csrf` or the server
 *    refuses it. The token is read per call because it rotates on login.
 *
 * The selected tenant/workspace/project is **not** attached here: the server-side
 * session carries the authoritative data scope and `POST /api/auth/scope` mirrors
 * it into cookies, so the browser carries the selection on every request without
 * the adapter doing anything. URL query parameters are ignored by the server.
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
  return typeof value === 'object' && value !== null && typeof (value as ComlinoEnvelope).success === 'boolean'
}

export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    request(config) {
      return withCsrfHeader(config)
    },
    response(data) {
      if (!isComlinoEnvelope(data)) return data
      if (data.success) return data.data
      const message = typeof data.message === 'string' && data.message.trim() ? data.message : '请求失败'
      const code = typeof data.code === 'string' ? data.code : 'UNKNOWN'
      throw new Error(`${message} (${code})`)
    }
  }
}
