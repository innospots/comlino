/**
 * Multi-tenant scope resolution for the Portal shell.
 *
 * Session scope is authoritative. On a fresh login the server session has no
 * tenant yet: this shell restores the last visited tenant from the browser's
 * `comlino_last_tenant` cookie when the user still belongs to it, otherwise it
 * sends the user to `/select-tenant`. The cookie is only a hint; the server
 * re-validates membership when `POST /api/auth/scope` is called.
 */
import { readCookie, switchScope } from '@comlino/ui-modules'

export const LAST_TENANT_COOKIE = 'comlino_last_tenant'

let currentTenant: string | undefined

export function activeTenant(): string | undefined {
  return currentTenant
}

export function rememberTenant(tenantId: string): void {
  if (typeof document === 'undefined') return
  document.cookie = `${LAST_TENANT_COOKIE}=${encodeURIComponent(tenantId)}; Path=/; Max-Age=2592000; SameSite=Lax`
}

export function readLastTenant(): string | undefined {
  return readCookie(LAST_TENANT_COOKIE)
}

function currentPath(): string {
  return typeof window === 'undefined' ? '/' : window.location.pathname
}

function redirect(to: string): void {
  if (typeof window === 'undefined') return
  if (window.location.pathname !== to) window.location.replace(to)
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

interface TenantRow {
  id: string
  status: string
}

interface ProfileView {
  scope: { type: string; tenantId?: string }
}

export async function resolveActiveScope(): Promise<void> {
  const profile = await fetchJson<ProfileView>('/api/auth/me')
  const path = currentPath()
  if (!profile) {
    if (path !== '/login' && path !== '/register') redirect('/login')
    return
  }

  const tenants = (await fetchJson<TenantRow[]>('/api/tenants')) ?? []
  const accessible = (id: string | undefined): boolean =>
    id !== undefined && tenants.some((tenant) => tenant.id === id && tenant.status === 'ACTIVE')

  const sessionTenant = profile.scope && 'tenantId' in profile.scope ? profile.scope.tenantId : undefined
  if (accessible(sessionTenant)) {
    currentTenant = sessionTenant
    rememberTenant(sessionTenant as string)
  } else {
    const last = readLastTenant()
    if (accessible(last)) {
      const result = await switchScope({ tenantId: last as string })
      if (result.ok) {
        currentTenant = last
        rememberTenant(last as string)
      }
    }
  }

  if (currentTenant !== undefined) {
    if (path === '/' || path === '/login' || path === '/register') redirect('/demo/products')
    return
  }
  if (path !== '/demo/select-tenant' && path !== '/demo/accept-invitation') redirect('/demo/select-tenant')
}
