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
 *
 * This file is wiring only. Routes live in `backend/api/`, resource codes in
 * `backend/resources.ts`, and the page DSL in `backend/pages/yaml/` — so
 * `backend/` holds the module's whole server side rather than a fragment of it.
 */
import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import { registerPreferenceRoutes } from './backend/api/preferences.js'

/**
 * Register the module's routes and services.
 *
 * `inject` must list every service read through `ctx.get()`. The extension
 * loader passes it to Cordis, so without `inject: ['api']` the component starts
 * before the API registry exists and `ctx.get('api')` is `undefined`.
 */
function component(ctx: Context): void {
  registerPreferenceRoutes(ctx.get('api') as ApiRegistry)
}

component.inject = ['api']

export default component
