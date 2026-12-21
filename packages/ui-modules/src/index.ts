/**
 * `@comlino/ui-modules` — frontend module integration for Comlino applications.
 *
 * The root entry is **browser-safe**: it uses no Node built-ins, so an
 * application can import `mergeModuleExtensions` in client code without pulling
 * filesystem APIs into the bundle. Build-time tooling lives in the subpaths:
 *
 * - `@comlino/ui-modules/vite` — the `comlinoModules()` Vite plugin;
 * - `@comlino/ui-modules/discover` — module discovery for custom pipelines;
 * - `@comlino/ui-modules/layout` — the default admin layout DSL document.
 *
 * This package deliberately contains no business components and no Pactor
 * runtime.
 */
export {
  mergeModuleExtensions,
  type MergeOptions,
  type MergedModuleExtensions,
  type ModuleExtensionBundle
} from './extensions.js'
export {
  DEFAULT_COOKIE_NAMES,
  configureCookieNames,
  getCookieNames,
  loadRuntimeCookieNames,
  type CookieNameOverrides,
  type CookieNames
} from './cookies.js'
export { CSRF_COOKIE, CSRF_HEADER, readCsrfToken, withCsrfHeader } from './csrf.js'
export {
  PROJECT_COOKIE,
  SCOPE_CHANGED_EVENT,
  SCOPE_ENDPOINT,
  TENANT_COOKIE,
  WORKSPACE_COOKIE,
  readCookie,
  switchScope,
  type ScopeSelection,
  type SwitchScopeResult
} from './scope.js'
