/**
 * Module backend entry (Comlino extension component, plan A).
 *
 * Contract: a plain Cordis component. Every route is declared through
 * `ctx.api.register()` with an explicit `access` policy, so authentication,
 * scope resolution, IAM authorization and audit run exactly as for framework
 * routes. This file is compiled by `tsc` into `dist/server.js` and loaded by
 * `@comlino/extensions` from the immutable artifact — it is never bundled into
 * the browser.
 *
 * It deliberately does **not** use Pactor's `export const handlers` shape: that
 * shape bypasses Comlino's authorization model entirely.
 */
import type { Context } from 'cordis'
import type { ApiRegistry, RouteRequest } from '@comlino/service'

/** Preference payload managed by this module. */
interface Preferences {
  displayName: string
  locale: string
  timezone: string
}

/** In-memory store: this example module ships no persistence. */
const preferences = new Map<string, Preferences>()

/** Tenant + principal: preferences are per user inside a tenant. */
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
 * Register the module's routes and services.
 *
 * `access` is mandatory and deny-by-default: `profile.preference:read` is
 * contributed in `contributions.ts`, so the resource must be granted before any
 * of these routes answer.
 *
 * `inject` must list every service read through `ctx.get()`. The extension
 * loader passes it to Cordis, so without `inject: ['api']` the component starts
 * before the API registry exists and `ctx.get('api')` is `undefined`.
 */
function component(ctx: Context): void {
  const api = ctx.get('api') as ApiRegistry
  const access = { type: 'resource', resource: 'profile.preference:read', scope: 'tenant' } as const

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

component.inject = ['api']

export default component
