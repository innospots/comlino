/**
 * Active tenant resolution.
 *
 * Comlino authorizes per tenant, so the client must know which tenant it is
 * acting in before requesting pages. The personal profile auto-provisions exactly
 * one tenant at registration, so "the only tenant the user belongs to" is
 * unambiguous here. A multi-tenant portal would instead let the user pick and
 * persist the choice.
 *
 * Anonymous visitors have no tenant: the server then returns only public pages,
 * which is the intended behavior rather than an error.
 */
import { setActiveTenant } from './http-adapter'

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
 * Fetch the current user's tenants and return the first active one.
 *
 * Returns `undefined` when the caller is anonymous (401), has no tenant yet
 * (empty list), or the request fails — the application then renders public pages
 * only instead of blocking startup.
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
  setActiveTenant(active.id)
  return active
}
