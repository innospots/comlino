/** Browser API helpers for the workspace demo pages. */

export interface MeView {
  id: string
  username: string
  displayName?: string
  email?: string
  scope: { type: string; tenantId?: string; workspaceId?: string }
  permissions: string[]
}

export interface WorkspaceSummary {
  id: string
  code: string
  name: string
  status: string
}

export interface WorkspaceMemberRow {
  userId: string
  joinedAt: string
}

export interface WorkspaceUserRow {
  id: string
  username: string
  displayName: string
  email?: string
  status: string
}

export interface MemberRoleRow {
  userId: string
  role: string
}

export const WORKSPACE_ROLE_LABELS: Record<string, string> = {
  'workspace-admin': '空间管理员',
  'workspace-member': '空间成员',
  'workspace-viewer': '只读成员'
}

export const WORKSPACE_ROLES = [
  { value: 'workspace-admin', label: '空间管理员' },
  { value: 'workspace-member', label: '空间成员' },
  { value: 'workspace-viewer', label: '只读成员' }
] as const

function readCsrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith('comlino_csrf=')) {
      return decodeURIComponent(trimmed.slice('comlino_csrf='.length))
    }
  }
  return undefined
}

export async function apiRequest<T>(method: string, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = readCsrfToken()
    if (csrf) headers['x-comlino-csrf'] = csrf
  }
  const response = await fetch(url, {
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  })
  const payload = (await response.json().catch(() => undefined)) as
    | { success?: boolean; data?: T; message?: string }
    | undefined
  if (!response.ok || payload?.success !== true) {
    throw new Error(payload?.message ?? `请求失败 (${response.status})`)
  }
  return payload.data as T
}

export async function switchWorkspace(tenantId: string, workspaceId: string): Promise<void> {
  await apiRequest('POST', '/api/auth/scope', { tenantId, workspaceId })
}

export function navigate(to: string): void {
  window.location.assign(to)
}

export function workspacePath(workspaceId: string, suffix = ''): string {
  return `/demo/workspaces/${encodeURIComponent(workspaceId)}${suffix}`
}
