/**
 * Comlino HTTP adapter for the Pactor runtime.
 *
 * Two Comlino-specific contracts that Pactor cannot guess:
 *
 * 1. **Tenant scope.** Authorization is resolved per tenant: without
 *    `x-comlino-tenant` the server sees a `system` scope, finds no role binding
 *    and returns an empty permission set — every resource-gated page and menu
 *    silently disappears. The header is therefore injected on every request
 *    once the current tenant is known.
 *
 * 2. **Result envelope.** Pactor's default `createHttpHooks()` unwraps
 *    `{ code, data, message }` and throws when `code !== 0`. Comlino answers with
 *    `{ success, code, data, requestId }` where `code` is a **string** (`"OK"`),
 *    so the default hook would throw on every successful call. This adapter
 *    encodes Comlino's contract instead.
 *
 * 3. **CSRF.** A cookie-authenticated unsafe request must echo the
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

/** Header carrying the active tenant; the server resolves scope from it. */
export const TENANT_HEADER = 'x-comlino-tenant'

/**
 * Active tenant id, shared by every request the adapter makes.
 *
 * Module-level state is deliberate: `httpAdapter` must be referentially stable
 * (it participates in the runtime's page-factory memo), yet the tenant is only
 * known after an async bootstrap.
 */
let currentTenant: string | undefined

/** Set the active tenant for all subsequent requests; `undefined` clears it. */
export function setActiveTenant(tenantId: string | undefined): void {
  currentTenant = tenantId
}

/** Current active tenant, for diagnostics and tests. */
export function activeTenant(): string | undefined {
  return currentTenant
}

export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    request(config) {
      const headers: Record<string, string> = { ...(config.headers as Record<string, string>) }
      if (currentTenant !== undefined) headers[TENANT_HEADER] = currentTenant
      // `withCsrfHeader` reads the cookie per call: the token rotates on login.
      return withCsrfHeader({ ...config, headers })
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
