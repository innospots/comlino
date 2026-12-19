/**
 * Workspace/tenant scope resolution for the Pactor runtime.
 *
 * The server-side session owns the authoritative data scope; cookie values
 * written by `POST /api/auth/scope` are a display/legacy mirror. The shell only
 * decides *which* tenant/workspace this realm wants and asks the server to
 * persist it. Page/menu/API requests resolve the same session data scope.
 *
 * Cookies and selectors are untrusted client input, so they only select a scope:
 * `ScopeAccessHandler` re-validates membership/parent chains before persistence
 * or data access, and URL query parameters never select scope.
 */
import {
  TENANT_COOKIE,
  WORKSPACE_COOKIE,
  readCookie,
  switchScope
} from '@comlino/ui-modules'

/** The selection this realm resolved, mirrored in module state for diagnostics. */
let currentTenant: string | undefined
let currentWorkspace: string | undefined

export function activeTenant(): string | undefined {
  return currentTenant
}

export function activeWorkspace(): string | undefined {
  return currentWorkspace
}

/**
 * Scope headers for APIs that do not operate on the globally selected workspace.
 *
 * The realm keeps the workspace cookie for module data (for example the demo
 * notes). Workspace administration is tenant-scoped, so those calls explicitly
 * select the tenant and clear the workspace instead of mutating the cookie that
 * other pages rely on. Member APIs select the workspace from their own path.
 */
export function scopeHeaders(url: string): Record<string, string> {
  const tenantId = currentTenant
  if (tenantId === undefined) return {}

  let path = url
  try {
    path = new URL(url, window.location.origin).pathname
  } catch {
    // Keep the raw value for relative URLs that URL cannot parse in this runtime.
    path = url.split('?')[0] ?? url
  }

  if (path === '/api/workspaces') {
    return { 'x-comlino-tenant': tenantId, 'x-comlino-workspace': '' }
  }

  const memberPath = /^\/api\/workspaces\/([^/]+)\/members(?:\/|$)/.exec(path)
  if (memberPath !== null) {
    return {
      'x-comlino-tenant': tenantId,
      'x-comlino-workspace': decodeURIComponent(memberPath[1] ?? '')
    }
  }

  if (path === '/api/iam/users' || path.startsWith('/api/iam/users/')) {
    return { 'x-comlino-tenant': tenantId, 'x-comlino-workspace': '' }
  }

  return {}
}

function unwrap<T>(body: unknown): T | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const envelope = body as { success?: boolean; data?: T }
  if (envelope.success === true) return envelope.data
  return body as T
}

async function fetchJson<T>(url: string): Promise<T | undefined> {
  try {
    const response = await fetch(url, {
      credentials: 'include',
      headers: { accept: 'application/json' },
      cache: 'no-store'
    })
    if (!response.ok) return undefined
    return unwrap<T>(await response.json())
  } catch {
    return undefined
  }
}

function firstActive<T extends { status: string }>(rows: T[] | undefined): T | undefined {
  if (!Array.isArray(rows)) return undefined
  return rows.find((row) => row.status === 'ACTIVE') ?? rows[0]
}

/**
 * Resolve and persist this realm's scope.
 *
 * Order matters: `GET /api/tenants` is self-scoped (it returns only the caller's
 * memberships), so it works before any selection exists. Each later read relies on
 * the cookie the previous step wrote — which is exactly what a module API call
 * would see, so the whole chain is exercised, not simulated.
 *
 * Existing cookies are reused when they still point at an accessible id, so a
 * reload neither rewrites cookies nor loses a user's choice.
 *
 * Anonymous visitors resolve nothing; the server then serves public pages only,
 * which is the intended behavior rather than an error.
 */
function workspaceIdFromPath(): string | undefined {
  if (typeof window === 'undefined') return undefined
  const match = /^\/demo\/workspaces\/([^/]+)(?:\/|$)/.exec(window.location.pathname)
  if (!match) return undefined
  try {
    return decodeURIComponent(match[1] ?? '') || undefined
  } catch {
    return match[1]
  }
}

export async function resolveActiveScope(): Promise<void> {
  const tenants = await fetchJson<Array<{ id: string; status: string }>>('/api/tenants')
  const tenant = firstActive(tenants)
  if (!tenant) return

  if (readCookie(TENANT_COOKIE) !== tenant.id) {
    // Selecting the tenant also clears any workspace/project from another tenant,
    // so the next read cannot be authorized by a stale parent.
    if (!(await switchScope({ tenantId: tenant.id })).ok) return
  }
  currentTenant = tenant.id

  const workspaces = await fetchJson<Array<{ id: string; status: string }>>('/api/workspaces')
  const pathWorkspaceId = workspaceIdFromPath()
  const cookieWorkspaceId = readCookie(WORKSPACE_COOKIE)
  const workspace =
    (pathWorkspaceId !== undefined
      ? (workspaces ?? []).find((row) => row.id === pathWorkspaceId) ?? { id: pathWorkspaceId, status: 'ACTIVE' }
      : undefined) ??
    (cookieWorkspaceId !== undefined ? (workspaces ?? []).find((row) => row.id === cookieWorkspaceId) : undefined) ??
    firstActive(workspaces)
  if (!workspace) return

  if (cookieWorkspaceId !== workspace.id) {
    if (!(await switchScope({ tenantId: tenant.id, workspaceId: workspace.id })).ok) return
  }
  currentWorkspace = workspace.id
}
