/**
 * Comlino HTTP adapter for the Pactor runtime.
 *
 * Two Comlino-specific contracts Pactor cannot guess:
 *
 * 1. **Result envelope.** Pactor's default `createHttpHooks()` unwraps
 *    `{ code, data, message }` and throws when `code !== 0`. Comlino answers with
 *    `{ success, code, data, requestId }` where `code` is a **string** (`"OK"`),
 *    so the default hook would throw on every successful call. This adapter
 *    encodes Comlino's contract instead.
 *
 * 2. **CSRF.** Requests authenticate with the session cookie, so an unsafe one
 *    must echo the `comlino_csrf` cookie in `x-comlino-csrf` or the server
 *    refuses it. The token is read per call because it rotates on login.
 *
 * The realm-level selected tenant/workspace normally lives in cookies written
 * by `POST /api/auth/scope`, so the browser carries it on every request. The one
 * exception is workspace administration: those APIs are tenant-scoped and must
 * explicitly clear the workspace selection, so `scopeHeaders` adds per-request
 * selector headers without mutating the shared cookies.
 */
import type { PactorHttpHooks } from '@pactor-app/app'
import { withCsrfHeader } from '@comlino/ui-modules'
import { scopeHeaders } from './context.js'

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
      return withCsrfHeader({
        ...config,
        headers: { ...(config.headers ?? {}), ...scopeHeaders(config.url) }
      })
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
