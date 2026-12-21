/**
 * Cookie names and header builders for the selected scope.
 *
 * Scope cookies are a display/legacy mirror: the authoritative browser data
 * scope lives on the server-side session (`tenantId`/`workspaceId`/`projectId`
 * and `scopeVersion`). The switch endpoint updates both together; URL query
 * parameters never select scope and a stale/mutated cookie is resynced from the
 * session.
 *
 * Cookies are untrusted client input; the `ScopeAccessHandler` verifies
 * membership/parent chains for scoped routes and IAM revalidates role bindings,
 * so a cookie naming an unreachable tenant never grants access.
 */
import type { Scope } from '@comlino/base'
import {
  DEFAULT_COOKIE_NAMES,
  resolveCookieNames,
  serializeCookie,
  type CookiePolicy
} from './session-cookies.js'

/** Default cookie carrying the selected tenant id. */
export const TENANT_COOKIE = DEFAULT_COOKIE_NAMES.tenant
/** Default cookie carrying the selected workspace id. */
export const WORKSPACE_COOKIE = DEFAULT_COOKIE_NAMES.workspace
/** Default cookie carrying the selected project id. */
export const PROJECT_COOKIE = DEFAULT_COOKIE_NAMES.project

/** Attributes applied to every scope cookie. */
export interface ScopeCookieOptions extends CookiePolicy {
  /** Lifetime in seconds; omit for a session cookie. */
  maxAge?: number
}

// Same serializer as the session cookies: one policy for every cookie the
// framework sets, so none of them can drift to weaker attributes.
function serializeScopeCookie(
  name: string,
  value: string,
  options: ScopeCookieOptions
): string {
  const { names: _names, ...attributes } = options
  return serializeCookie(name, value, attributes)
}

/**
 * Cookies describing a selected scope.
 *
 * Every id absent from the scope is cleared, so switching from a project back to a
 * tenant cannot leave a stale workspace cookie behind.
 */
export function scopeCookies(scope: Scope, options: ScopeCookieOptions = {}): string[] {
  const names = resolveCookieNames(options.names)
  const tenantId = 'tenantId' in scope ? scope.tenantId : undefined
  const workspaceId = scope.type === 'workspace' || scope.type === 'project' ? scope.workspaceId : undefined
  const projectId = scope.type === 'project' ? scope.projectId : undefined
  const cleared = { ...options, maxAge: 0 }
  return [
    tenantId !== undefined
      ? serializeScopeCookie(names.tenant, tenantId, options)
      : serializeScopeCookie(names.tenant, '', cleared),
    workspaceId !== undefined
      ? serializeScopeCookie(names.workspace, workspaceId, options)
      : serializeScopeCookie(names.workspace, '', cleared),
    projectId !== undefined
      ? serializeScopeCookie(names.project, projectId, options)
      : serializeScopeCookie(names.project, '', cleared)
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
