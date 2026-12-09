/**
 * Comlino HTTP adapter for the admin Pactor runtime.
 *
 * Admin requests carry no tenant header: the admin realm authorizes at system
 * scope. Two Comlino-specific contracts differ from Pactor's defaults:
 *
 * 1. **Result envelope** — Pactor's `createHttpHooks()` unwraps
 *    `{ code, data, message }`; Comlino answers `{ success, code, data }` with a
 *    string `code`, so the default hook would throw on every success.
 * 2. **CSRF** — a cookie-authenticated unsafe request must echo the
 *    `comlino_csrf` cookie in `x-comlino-csrf`, otherwise the server refuses it.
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
    request<T extends { headers?: Record<string, string> }>(config: T): T {
      // Reads the token per call: it changes on every login, so caching it in
      // module state would send a stale value after re-authentication.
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
