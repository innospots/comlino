/**
 * Double-submit CSRF client helper (browser-safe).
 *
 * The server sets two cookies at login: an `httpOnly` session cookie that page
 * scripts cannot read, and a script-readable CSRF cookie (default
 * `comlino_csrf`). An unsafe request that authenticates by the session cookie
 * must echo the token in `x-comlino-csrf`.
 *
 * The CSRF cookie name follows `security.cookie.names`; bootstrap code should
 * call `loadRuntimeCookieNames()` from this package before rendering so custom
 * names are used automatically. `readCsrfToken`/`withCsrfHeader` also accept an
 * explicit cookie name for direct callers.
 *
 * A cross-site page can make the browser *send* the session cookie, but it
 * cannot *read* the CSRF cookie (same-origin policy), so it cannot produce a
 * matching header. That asymmetry is the whole protection.
 */
import { DEFAULT_COOKIE_NAMES, getCookieNames } from './cookies.js'

/** Default cookie carrying the CSRF token; readable by page scripts by design. */
export const CSRF_COOKIE = DEFAULT_COOKIE_NAMES.csrf

/** Header an unsafe, cookie-authenticated request must echo the token in. */
export const CSRF_HEADER = 'x-comlino-csrf'

/** Read the current CSRF token, or `undefined` outside a browser / before login. */
export function readCsrfToken(
  cookieHeader?: string,
  cookieName: string = getCookieNames().csrf
): string | undefined {
  const source =
    cookieHeader ?? (typeof document !== 'undefined' ? document.cookie : undefined)
  if (!source) return undefined
  for (const part of source.split(';')) {
    const trimmed = part.trim()
    if (!trimmed.startsWith(`${cookieName}=`)) continue
    const value = trimmed.slice(cookieName.length + 1)
    return value.length > 0 ? decodeURIComponent(value) : undefined
  }
  return undefined
}

/**
 * Attach the CSRF header when a token is available.
 *
 * Safe to call for every request: a `GET` simply carries a harmless extra
 * header, and an unauthenticated call has no token to send.
 */
export function withCsrfHeader<T extends { headers?: Record<string, string> }>(
  request: T,
  cookieHeader?: string,
  cookieName: string = getCookieNames().csrf
): T {
  const token = readCsrfToken(cookieHeader, cookieName)
  if (token === undefined) return request
  return { ...request, headers: { ...(request.headers ?? {}), [CSRF_HEADER]: token } }
}
