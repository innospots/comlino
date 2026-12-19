/**
 * Active tenant resolution.
 *
 * Comlino authorizes per tenant, so the client must decide which tenant it acts in
 * before requesting pages. That selection is persisted by the server in the
 * session data scope via `POST /api/auth/scope`, with `comlino_tenant` rewritten
 * as a mirror cookie; the server resolves the same session scope for the sitemap
 * request, page request and every module API call. There is no header to keep in
 * sync and nothing to put in the URL.
 *
 * The personal profile auto-provisions exactly one tenant at registration, so
 * "the only tenant the user belongs to" is unambiguous here. A multi-tenant portal
 * lets the user pick instead.
 *
 * Anonymous visitors have no tenant: the server then returns only public pages,
 * which is the intended behavior rather than an error.
 */
import { switchScope } from '@comlino/ui-modules'

/** Tenant record shape returned by `GET /api/tenants`. */
export interface TenantRecord {
  id: string
  name: string
  code: string
  type: string
  status: string
}

/** Comlino result envelope, unwrapped locally (this runs before the adapter). */
interface Envelope<T> {
  success?: boolean
  data?: T
}

function unwrap<T>(body: unknown): T | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  const envelope = body as Envelope<T>
  if (envelope.success === true) return envelope.data
  // Native (non-enveloped) payloads are returned as-is.
  return body as T
}

/**
 * Resolve the current user's tenant and persist it as the active selection.
 *
 * Returns `undefined` when the caller is anonymous (401), has no tenant yet
 * (empty list), or the selection is refused — the application then renders public
 * pages only instead of blocking startup.
 */
export async function resolveActiveTenant(): Promise<TenantRecord | undefined> {
  let response: Response
  try {
    response = await fetch('/api/tenants', {
      credentials: 'include',
      headers: { accept: 'application/json' },
      cache: 'no-store'
    })
  } catch {
    return undefined
  }
  if (!response.ok) return undefined
  const body = (await response.json().catch(() => undefined)) as unknown
  const tenants = unwrap<TenantRecord[]>(body)
  if (!Array.isArray(tenants)) return undefined
  const active = tenants.find((tenant) => tenant.status === 'ACTIVE') ?? tenants[0]
  if (active === undefined) return undefined

  // The server re-checks membership and writes the cookies; a refusal leaves the
  // selection empty, so the shell falls back to public pages.
  const switched = await switchScope({ tenantId: active.id })
  if (!switched.ok) return undefined
  return active
}
