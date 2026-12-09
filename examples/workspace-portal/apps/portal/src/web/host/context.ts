/**
 * Workspace/tenant scope resolution for the Pactor runtime.
 * Module APIs require explicit scope headers; the shell resolves them once
 * before mounting the sitemap.
 */
export const TENANT_HEADER = 'x-comlino-tenant'
export const WORKSPACE_HEADER = 'x-comlino-workspace'

let currentTenant: string | undefined
let currentWorkspace: string | undefined

export function setActiveTenant(tenantId: string | undefined): void {
  currentTenant = tenantId
}

export function setActiveWorkspace(workspaceId: string | undefined): void {
  currentWorkspace = workspaceId
}

export function activeTenant(): string | undefined {
  return currentTenant
}

export function activeWorkspace(): string | undefined {
  return currentWorkspace
}

function unwrap<T>(body: unknown): T | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const envelope = body as { success?: boolean; data?: T }
  if (envelope.success === true) return envelope.data
  return body as T
}

async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | undefined> {
  try {
    const response = await fetch(url, {
      credentials: 'include',
      headers: { accept: 'application/json', ...headers },
      cache: 'no-store'
    })
    if (!response.ok) return undefined
    return unwrap<T>(await response.json())
  } catch {
    return undefined
  }
}

export async function resolveActiveScope(): Promise<void> {
  const tenants = await fetchJson<Array<{ id: string; status: string }>>('/api/tenants')
  const tenant = tenants?.find((row) => row.status === 'ACTIVE') ?? tenants?.[0]
  if (!tenant) return
  setActiveTenant(tenant.id)

  const workspaces = await fetchJson<Array<{ id: string; status: string }>>('/api/workspaces', {
    [TENANT_HEADER]: tenant.id
  })
  const workspace = workspaces?.find((row) => row.status === 'ACTIVE') ?? workspaces?.[0]
  if (workspace) setActiveWorkspace(workspace.id)
}
