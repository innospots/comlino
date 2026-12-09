/**
 * Cookie names and header builders for the selected scope.
 *
 * The active tenant/workspace/project travel in cookies, not in the URL: a
 * selection is a property of the browser session, it must survive navigation, and
 * it must not appear in links or referrers. Switching rewrites the cookie values.
 *
 * Cookies are client-controlled, so they select a scope but never authorize one.
 * Every request re-resolves membership, parent relationships and role bindings;
 * a cookie naming a tenant the caller cannot reach yields an empty role set and a
 * 403, exactly like a forged header would.
 */
import type { Scope } from '@comlino/base'
import { serializeCookie } from './session-cookies.js'

/** Cookie carrying the selected tenant id. */
export const TENANT_COOKIE = 'comlino_tenant'
/** Cookie carrying the selected workspace id. */
export const WORKSPACE_COOKIE = 'comlino_workspace'
/** Cookie carrying the selected project id. */
export const PROJECT_COOKIE = 'comlino_project'

/** Attributes applied to every scope cookie. */
export interface ScopeCookieOptions {
  /** `Path=/` so every page and API sees the same selection. */
  path?: string
  /** Lifetime in seconds; omit for a session cookie. */
  maxAge?: number
  /** `Secure` is required in production; mirrors the session cookie. */
  secure?: boolean
  /** `SameSite` matching the session cookie policy. */
  sameSite?: 'lax' | 'strict' | 'none'
}

// Same serializer as the session cookies: one policy for every cookie the
// framework sets, so none of them can drift to weaker attributes.
const serialize = (name: string, value: string, options: ScopeCookieOptions): string =>
  serializeCookie(name, value, options)

/**
 * Cookies describing a selected scope.
 *
 * Every id absent from the scope is cleared, so switching from a project back to a
 * tenant cannot leave a stale workspace cookie behind.
 */
export function scopeCookies(scope: Scope, options: ScopeCookieOptions = {}): string[] {
  const tenantId = 'tenantId' in scope ? scope.tenantId : undefined
  const workspaceId = scope.type === 'workspace' || scope.type === 'project' ? scope.workspaceId : undefined
  const projectId = scope.type === 'project' ? scope.projectId : undefined
  const cleared = { ...options, maxAge: 0 }
  return [
    tenantId !== undefined ? serialize(TENANT_COOKIE, tenantId, options) : serialize(TENANT_COOKIE, '', cleared),
    workspaceId !== undefined
      ? serialize(WORKSPACE_COOKIE, workspaceId, options)
      : serialize(WORKSPACE_COOKIE, '', cleared),
    projectId !== undefined ? serialize(PROJECT_COOKIE, projectId, options) : serialize(PROJECT_COOKIE, '', cleared)
  ]
}

/** Parse a `cookie` header into a name -> value map. */
export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {}
  if (!header) return result
  for (const part of header.split(';')) {
    const trimmed = part.trim()
    if (trimmed === '') continue
    const index = trimmed.indexOf('=')
    if (index <= 0) continue
    const name = trimmed.slice(0, index)
    const value = trimmed.slice(index + 1)
    try {
      result[name] = decodeURIComponent(value)
    } catch {
      result[name] = value
    }
  }
  return result
}
