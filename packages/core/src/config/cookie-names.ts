/**
 * Configurable names for the cookies the framework sets and reads.
 *
 * Defaults preserve the historical `comlino_*` names. Deployments that share a
 * hostname across ports (cookies ignore ports) can override names per service so
 * admin/portal or multiple apps do not overwrite each other's session state.
 */
export interface CookieNames {
  /** HttpOnly session token cookie. */
  session: string
  /** Script-readable double-submit CSRF cookie. */
  csrf: string
  /** Mirror cookie for the selected tenant. */
  tenant: string
  /** Mirror cookie for the selected workspace. */
  workspace: string
  /** Mirror cookie for the selected project. */
  project: string
}

/** Partial override; omitted keys fall back to {@link DEFAULT_COOKIE_NAMES}. */
export type CookieNameOverrides = Partial<CookieNames>

/** Browser-safe cookie-name token pattern; conservative subset of RFC 6265. */
export const COOKIE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/

/** Default cookie names used when configuration omits a name. */
export const DEFAULT_COOKIE_NAMES: Readonly<CookieNames> = Object.freeze({
  session: 'comlino_session',
  csrf: 'comlino_csrf',
  tenant: 'comlino_tenant',
  workspace: 'comlino_workspace',
  project: 'comlino_project'
})

/** Resolve partial overrides against defaults; invalid values fall back. */
export function resolveCookieNames(overrides?: CookieNameOverrides): CookieNames {
  const resolved: CookieNames = { ...DEFAULT_COOKIE_NAMES }
  if (!overrides) return resolved
  for (const key of Object.keys(DEFAULT_COOKIE_NAMES) as Array<keyof CookieNames>) {
    const value = overrides[key]
    if (typeof value === 'string' && COOKIE_NAME_PATTERN.test(value)) resolved[key] = value
  }
  return resolved
}
