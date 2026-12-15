/** Browser API helpers for the multi-tenant example pages. */

export const LAST_TENANT_COOKIE = 'comlino_last_tenant'

export interface TenantSummary {
  id: string
  name: string
  code: string
  type: string
  status: string
}

export interface ProductRow {
  id: string
  name: string
  description?: string
  status: string
  createdAt: string
}

export interface MemberRow {
  id: string
  userId: string
  status: string
  joinedAt: string
}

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

export function readLastTenant(): string | undefined {
  if (typeof document === 'undefined') return undefined
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(`${LAST_TENANT_COOKIE}=`)) {
      const value = decodeURIComponent(trimmed.slice(LAST_TENANT_COOKIE.length + 1))
      return value === '' ? undefined : value
    }
  }
  return undefined
}

export function rememberTenant(tenantId: string): void {
  if (typeof document === 'undefined') return
  document.cookie = `${LAST_TENANT_COOKIE}=${encodeURIComponent(tenantId)}; Path=/; Max-Age=2592000; SameSite=Lax`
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
    | { success?: boolean; data?: T; message?: string; code?: string }
    | undefined
  if (!response.ok || payload?.success !== true) {
    const message = payload?.message ?? `请求失败 (${response.status})`
    throw new Error(message)
  }
  return payload.data as T
}

export async function switchTenant(tenantId: string): Promise<void> {
  await apiRequest<{ scope: unknown }>('POST', '/api/auth/scope', { tenantId })
  rememberTenant(tenantId)
}

export function navigate(to: string): void {
  window.location.assign(to)
}
