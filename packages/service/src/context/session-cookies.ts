/**
 * Serialization of the cookies this framework sets.
 *
 * Every cookie must follow the deployment's `security.cookie` policy: `Secure` in
 * production, and the configured `SameSite`. The attributes used to be hard-coded
 * per endpoint, which silently downgraded a session cookie to `SameSite=Lax`
 * without `Secure` even when the configuration demanded otherwise.
 *
 * Cookie names default to the historical `comlino_*` keys and may be overridden
 * via `security.cookie.names` so applications sharing a hostname on different
 * ports (cookies are not port-scoped) do not overwrite each other's login state.
 *
 * `set-cookie` cannot be folded into one comma-separated header (RFC 6265); every
 * function here returns one string per cookie, and the HTTP adapter emits one
 * header per string.
 */
import {
  DEFAULT_COOKIE_NAMES,
  resolveCookieNames,
  type CookieNameOverrides,
  type CookieNames
} from '@comlino/core/config'

export { DEFAULT_COOKIE_NAMES, resolveCookieNames }
export type { CookieNameOverrides, CookieNames }

/** Cookie holding the session token; `httpOnly`, so scripts cannot read it. */
export const SESSION_COOKIE = DEFAULT_COOKIE_NAMES.session
/** Cookie holding the CSRF token; readable by scripts by design (double submit). */
export const CSRF_COOKIE = DEFAULT_COOKIE_NAMES.csrf

/** Deployment cookie policy; mirrors `security.cookie`. */
export interface CookiePolicy {
  /** `Secure` attribute. Required in production. */
  secure?: boolean
  /** `SameSite` attribute; defaults to `Lax`. */
  sameSite?: 'lax' | 'strict' | 'none'
  /** `Path` attribute; defaults to `/`. */
  path?: string
  /** Optional per-cookie name overrides; omitted names use framework defaults. */
  names?: CookieNameOverrides
}

/** Attributes specific to one cookie. */
export interface CookieAttributes {
  /** `Secure` attribute. Required in production. */
  secure?: boolean
  /** `SameSite` attribute; defaults to `Lax`. */
  sameSite?: 'lax' | 'strict' | 'none'
  /** `Path` attribute; defaults to `/`. */
  path?: string
  /** Lifetime in seconds; omit for a session cookie, `0` to delete. */
  maxAge?: number
  /** Sets `HttpOnly`, so page scripts cannot read the value. */
  httpOnly?: boolean
}

/** Build the transport policy from `security.cookie` configuration. */
export function cookiePolicyFromConfig(
  cookie:
    | {
        secure?: boolean
        sameSite?: 'lax' | 'strict' | 'none'
        path?: string
        names?: CookieNameOverrides
      }
    | undefined
): CookiePolicy {
  return {
    secure: cookie?.secure ?? false,
    sameSite: cookie?.sameSite ?? 'lax',
    ...(cookie?.path !== undefined ? { path: cookie.path } : {}),
    ...(cookie?.names !== undefined ? { names: cookie.names } : {})
  }
}

function attributesOf(policy: CookiePolicy): CookieAttributes {
  const { names: _names, ...attributes } = policy
  return attributes
}

function sameSiteValue(value: CookiePolicy['sameSite']): string {
  return value === 'strict' ? 'Strict' : value === 'none' ? 'None' : 'Lax'
}

/**
 * Build one `set-cookie` value.
 *
 * `SameSite=None` requires `Secure` in every current browser; asking for `None`
 * without `Secure` would be silently ignored, so the combination is rejected
 * instead of shipping a cookie that no browser stores.
 */
export function serializeCookie(name: string, value: string, attributes: CookieAttributes = {}): string {
  const sameSite = attributes.sameSite ?? 'lax'
  if (sameSite === 'none' && attributes.secure !== true) {
    throw new Error(`Cookie ${name} requests SameSite=None without Secure; browsers would reject it`)
  }
  const parts = [`${name}=${encodeURIComponent(value)}`]
  parts.push(`Path=${attributes.path ?? '/'}`)
  if (attributes.maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(attributes.maxAge))}`)
  if (attributes.secure === true) parts.push('Secure')
  if (attributes.httpOnly === true) parts.push('HttpOnly')
  parts.push(`SameSite=${sameSiteValue(sameSite)}`)
  return parts.join('; ')
}

/**
 * The two cookies a successful login sets.
 *
 * `HttpOnly` is deliberately *not* applied to the CSRF cookie: the client must
 * echo it in `x-comlino-csrf`, and a cross-site page can send the cookie but
 * cannot read it, which is the whole protection.
 */
export function sessionCookies(
  input: { token: string; csrfToken: string; maxAge: number },
  policy: CookiePolicy = {}
): string[] {
  const names = resolveCookieNames(policy.names)
  const attributes = attributesOf(policy)
  return [
    serializeCookie(names.session, input.token, { ...attributes, maxAge: input.maxAge, httpOnly: true }),
    serializeCookie(names.csrf, input.csrfToken, { ...attributes, maxAge: input.maxAge })
  ]
}

/** Cookies that delete a name; used on logout so the browser drops the value. */
export function clearedCookies(names: ReadonlyArray<string>, policy: CookiePolicy = {}): string[] {
  const attributes = attributesOf(policy)
  return names.map((name) => serializeCookie(name, '', { ...attributes, maxAge: 0 }))
}
