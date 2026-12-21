/**
 * Browser-side cookie-name configuration (browser-safe).
 *
 * Defaults mirror the server's `comlino_*` cookie keys. The server publishes its
 * resolved names from `security.cookie.names` at `GET /api/runtime-config`;
 * bootstrap code should call {@link loadRuntimeCookieNames} before the first
 * request so custom names work without hard-coding them in the client.
 */

/** Names for the framework's five browser cookies. */
export interface CookieNames {
  session: string
  csrf: string
  tenant: string
  workspace: string
  project: string
}

/** Partial override; omitted keys fall back to {@link DEFAULT_COOKIE_NAMES}. */
export type CookieNameOverrides = Partial<CookieNames>

const COOKIE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/

/** Default cookie names; identical to the server defaults. */
export const DEFAULT_COOKIE_NAMES: Readonly<CookieNames> = Object.freeze({
  session: 'comlino_session',
  csrf: 'comlino_csrf',
  tenant: 'comlino_tenant',
  workspace: 'comlino_workspace',
  project: 'comlino_project'
})

let activeNames: CookieNames = { ...DEFAULT_COOKIE_NAMES }

function resolve(overrides?: CookieNameOverrides): CookieNames {
  const resolved: CookieNames = { ...DEFAULT_COOKIE_NAMES }
  if (!overrides) return resolved
  for (const key of Object.keys(DEFAULT_COOKIE_NAMES) as Array<keyof CookieNames>) {
    const value = overrides[key]
    if (typeof value === 'string' && COOKIE_NAME_PATTERN.test(value)) resolved[key] = value
  }
  return resolved
}

/** Set the active cookie names for this browser runtime; omitted keys use defaults. */
export function configureCookieNames(overrides?: CookieNameOverrides): CookieNames {
  activeNames = resolve(overrides)
  return { ...activeNames }
}

/** Read the active cookie names. */
export function getCookieNames(): CookieNames {
  return { ...activeNames }
}

/**
 * Load cookie names from the server's public runtime config endpoint.
 *
 * Missing/failed responses keep the current names (defaults unless already
 * configured), so a deployment with default cookies still works offline.
 */
export async function loadRuntimeCookieNames(
  endpoint = '/api/runtime-config'
): Promise<CookieNames> {
  if (typeof fetch !== 'function') return getCookieNames()
  try {
    const response = await fetch(endpoint, {
      credentials: 'same-origin',
      headers: { accept: 'application/json' },
      cache: 'no-store'
    })
    if (!response.ok) return getCookieNames()
    const body = (await response.json()) as { cookieNames?: CookieNameOverrides } | null
    if (!body || typeof body !== 'object' || typeof body.cookieNames !== 'object' || body.cookieNames === null) {
      return getCookieNames()
    }
    return configureCookieNames(body.cookieNames)
  } catch {
    return getCookieNames()
  }
}
