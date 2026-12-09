/**
 * Preference routes for the profile module.
 *
 * Route declarations live here rather than in the component entry so that the
 * authorization policy, the handler and the resource it depends on are visible
 * in one place. `server.ts` only wires the component together.
 */
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import { PREFERENCE_RESOURCE } from '../resources.js'

/** Preference payload managed by this module. */
export interface Preferences {
  displayName: string
  locale: string
  timezone: string
}

/** In-memory store: this example module ships no persistence. */
const preferences = new Map<string, Preferences>()

/**
 * Tenant + principal: preferences are per user inside a tenant.
 *
 * `scope: 'tenant'` on the routes is what makes this key safe: a principal
 * authorized in tenant A cannot read tenant B's entry even if it guesses the
 * user id.
 */
function keyOf(request: RouteRequest<unknown, unknown>): string {
  const scope = request.context.scope
  const tenantId = 'tenantId' in scope ? scope.tenantId : 'none'
  return `${tenantId}:${request.context.principal.id}`
}

function defaultsFor(request: RouteRequest<unknown, unknown>): Preferences {
  return {
    displayName: request.context.principal.displayName ?? '个人用户',
    locale: request.context.locale,
    timezone: request.context.timezone
  }
}

function normalize(input: Partial<Preferences>, fallback: Preferences): Preferences {
  const pick = (value: unknown, or: string): string =>
    typeof value === 'string' && value.trim() !== '' ? value : or
  return {
    displayName: pick(input.displayName, fallback.displayName),
    locale: pick(input.locale, fallback.locale),
    timezone: pick(input.timezone, fallback.timezone)
  }
}

/**
 * Register the module's preference endpoints.
 *
 * `access` is mandatory and deny-by-default: the resource is declared in
 * `resources.ts`, so it must be granted to a role before these routes answer.
 * Anonymous callers get 401, authenticated-but-ungranted callers get 403.
 */
export function registerPreferenceRoutes(api: ApiRegistry): void {
  const access = { type: 'resource', resource: PREFERENCE_RESOURCE, scope: 'tenant' } as const

  api.register({
    id: 'example.profile.preferences.read',
    method: 'GET',
    path: '/api/modules/pactor-app-profile/preferences',
    access,
    handler: (request) =>
      preferences.get(keyOf(request as RouteRequest<unknown, unknown>)) ??
      defaultsFor(request as RouteRequest<unknown, unknown>)
  })

  api.register({
    id: 'example.profile.preferences.update',
    method: 'PUT',
    path: '/api/modules/pactor-app-profile/preferences',
    access,
    handler: (request) => {
      const scoped = request as RouteRequest<unknown, unknown>
      const key = keyOf(scoped)
      const body = (request.body ?? {}) as Partial<Preferences>
      const next = normalize(body, preferences.get(key) ?? defaultsFor(scoped))
      preferences.set(key, next)
      return next
    }
  })
}
