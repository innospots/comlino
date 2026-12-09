/**
 * Double-submit CSRF client helper (browser-safe).
 *
 * The server sets two cookies at login: an `httpOnly` session cookie that page
 * scripts cannot read, and a plain `comlino_csrf` cookie. An unsafe request that
 * authenticates by the session cookie must echo the token in `x-comlino-csrf`.
 *
 * A cross-site page can make the browser *send* the session cookie, but it
 * cannot *read* the CSRF cookie (same-origin policy), so it cannot produce a
 * matching header. That asymmetry is the whole protection.
 */

/** Cookie carrying the CSRF token; readable by page scripts by design. */
export const CSRF_COOKIE = 'comlino_csrf'

/** Header an unsafe, cookie-authenticated request must echo the token in. */
export const CSRF_HEADER = 'x-comlino-csrf'

/** Read the current CSRF token, or `undefined` outside a browser / before login. */
export function readCsrfToken(cookieHeader?: string): string | undefined {
  const source =
    cookieHeader ?? (typeof document !== 'undefined' ? document.cookie : undefined)
  if (!source) return undefined
  for (const part of source.split(';')) {
    const trimmed = part.trim()
    if (!trimmed.startsWith(`${CSRF_COOKIE}=`)) continue
    const value = trimmed.slice(CSRF_COOKIE.length + 1)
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
  cookieHeader?: string
): T {
  const token = readCsrfToken(cookieHeader)
  if (token === undefined) return request
  return { ...request, headers: { ...(request.headers ?? {}), [CSRF_HEADER]: token } }
}
