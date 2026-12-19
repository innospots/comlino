/**
 * Tenant/workspace/project scope resolution for the Pactor runtime.
 *
 * The server-side session owns the authoritative data scope; cookies written by
 * `POST /api/auth/scope` are a display/legacy mirror. The sitemap fetch, page
 * fetch and module API calls all resolve the same session data scope. The shell
 * only decides *which* chain this realm wants and asks the server to persist it.
 *
 * `POST /api/auth/scope` verifies membership, workspace-in-tenant and
 * project-in-workspace through `ScopeAccessHandler`, then updates session and
 * mirror cookies together. URL query parameters never select scope.
 */
import {
  PROJECT_COOKIE,
  TENANT_COOKIE,
  WORKSPACE_COOKIE,
  readCookie,
  switchScope
} from '@comlino/ui-modules'

/** The selection this realm resolved, mirrored in module state for diagnostics. */
let currentTenant: string | undefined
let currentWorkspace: string | undefined
let currentProject: string | undefined

export function activeTenant(): string | undefined {
  return currentTenant
}

export function activeWorkspace(): string | undefined {
  return currentWorkspace
}

export function activeProject(): string | undefined {
  return currentProject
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
 * Resolve and persist the tenant -> workspace -> project chain.
 *
 * Each read is authorized by the cookie the previous step wrote, so a failure at
 * any level leaves a coherent, narrower selection instead of a half-applied one.
 * Anonymous visitors resolve nothing and the server then serves public pages.
 */
export async function resolveActiveScope(): Promise<void> {
  const tenants = await fetchJson<Array<{ id: string; status: string }>>('/api/tenants')
  const tenant = firstActive(tenants)
  if (!tenant) return

  if (readCookie(TENANT_COOKIE) !== tenant.id) {
    // Switching tenant clears workspace/project: a child id from another tenant
    // must never survive into the next request.
    if (!(await switchScope({ tenantId: tenant.id })).ok) return
  }
  currentTenant = tenant.id

  const workspaces = await fetchJson<Array<{ id: string; status: string }>>('/api/workspaces')
  const workspace = firstActive(workspaces)
  if (!workspace) return

  if (readCookie(WORKSPACE_COOKIE) !== workspace.id) {
    if (!(await switchScope({ tenantId: tenant.id, workspaceId: workspace.id })).ok) return
  }
  currentWorkspace = workspace.id

  const projects = await fetchJson<Array<{ id: string; status: string }>>(
    `/api/workspaces/${workspace.id}/projects`
  )
  const project = firstActive(projects)
  if (!project) return

  if (readCookie(PROJECT_COOKIE) !== project.id) {
    await switchScope({ tenantId: tenant.id, workspaceId: workspace.id, projectId: project.id })
  }
  currentProject = project.id
}
