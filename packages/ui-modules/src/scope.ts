/**
 * Selected-scope switching (browser-safe).
 *
 * The active tenant/workspace/project is a property of the browser session, so it
 * lives in cookies set by the server (`comlino_tenant`, `comlino_workspace`,
 * `comlino_project`). Keeping it out of the URL means a shared link never carries
 * someone else's selection, and keeping it out of per-request headers means the
 * client has nothing to synchronize: once the cookie is written, every request —
 * including full page loads — is already in the right scope.
 *
 * The client may *select* a scope but never *grant* one: `POST /api/auth/scope`
 * re-checks membership and the workspace/project chain before writing the
 * cookies, and every later request re-resolves authorization anyway.
 */
import { withCsrfHeader } from './csrf.js'

/** Server route that validates a selection and rewrites the scope cookies. */
export const SCOPE_ENDPOINT = '/api/auth/scope'

/** A selection to persist. Omitted ids are cleared from the cookies. */
export interface ScopeSelection {
  tenantId: string
  workspaceId?: string
  projectId?: string
}

/** Browser event emitted after a successful scope switch. */
export const SCOPE_CHANGED_EVENT = 'comlino:scope-changed'

/** Outcome of a switch: the scope the server actually decided to store. */
export type SwitchScopeResult =
  | { ok: true; scope: Record<string, unknown>; scopeVersion?: number }
  /** `status` is the HTTP status: 401 anonymous, 404 not a member / unknown id. */
  | { ok: false; status: number; message: string }

/**
 * Persist a scope selection, then let the caller re-read whatever it needs.
 *
 * Failure is returned rather than thrown: bootstrapping a shell should fall back
 * to "no selection" (the server then answers with public pages only) instead of
 * breaking the page for an anonymous visitor.
 */
export async function switchScope(
  selection: ScopeSelection,
  options: { endpoint?: string; fetch?: typeof fetch; cookieHeader?: string } = {}
): Promise<SwitchScopeResult> {
  const doFetch = options.fetch ?? fetch
  const request = withCsrfHeader(
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      // The cookies being written are the whole point of the call.
      credentials: 'include' as RequestCredentials,
      cache: 'no-store' as RequestCache,
      body: JSON.stringify(selection)
    },
    options.cookieHeader
  )
  let response: Response
  try {
    response = await doFetch(options.endpoint ?? SCOPE_ENDPOINT, request as RequestInit)
  } catch (error) {
    return { ok: false, status: 0, message: error instanceof Error ? error.message : 'network error' }
  }
  const body = (await response.json().catch(() => undefined)) as
    | { success?: boolean; data?: { scope?: Record<string, unknown>; scopeVersion?: number }; message?: string }
    | undefined
  if (!response.ok || body?.success !== true) {
    return {
      ok: false,
      status: response.status,
      message: typeof body?.message === 'string' ? body.message : `switch failed (${response.status})`
    }
  }
  const result: SwitchScopeResult = {
    ok: true,
    scope: body.data?.scope ?? {},
    ...(typeof body.data?.scopeVersion === 'number' ? { scopeVersion: body.data.scopeVersion } : {})
  }
  // Pages that keep dataSources mounted can listen and refetch instead of
  // rendering stale data from the previous scope.
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SCOPE_CHANGED_EVENT, { detail: result }))
  }
  return result
}

/** Read the value of one cookie, or `undefined` outside a browser. */
export function readCookie(name: string, cookieHeader?: string): string | undefined {
  const source = cookieHeader ?? (typeof document !== 'undefined' ? document.cookie : undefined)
  if (!source) return undefined
  for (const part of source.split(';')) {
    const trimmed = part.trim()
    if (!trimmed.startsWith(`${name}=`)) continue
    const value = trimmed.slice(name.length + 1)
    if (value === '') return undefined
    try {
      return decodeURIComponent(value)
    } catch {
      return value
    }
  }
  return undefined
}

/** Cookie carrying the selected tenant id (mirrors the server constant). */
export const TENANT_COOKIE = 'comlino_tenant'
/** Cookie carrying the selected workspace id. */
export const WORKSPACE_COOKIE = 'comlino_workspace'
/** Cookie carrying the selected project id. */
export const PROJECT_COOKIE = 'comlino_project'
