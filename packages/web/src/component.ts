/**
 * Cordis web component.
 *
 * Loads server YAML and configured Pactor modules, then registers the native
 * runtime routes. Console navigation/IAM are optional ports; missing ports degrade
 * to empty menus/permissions rather than bypassing page authorization.
 */
import type { Context } from 'cordis'
import type { Principal, Scope } from '@comlino/base'
import type { ComlinoComponentDefinition, ContributionSnapshot } from '@comlino/core/runtime'
import type { ConfigService } from '@comlino/core/config'
import { defaultScopePolicy, type ApiRegistry, type ScopePolicy } from '@comlino/service'
import { PactorResourceLoader } from './pactor/loader.js'
import { WebHostService } from './host/service.js'
import { registerRuntimeEndpoints } from './host/endpoint/register-runtime-endpoints.js'
import { assertClientBundleFresh } from './pactor/client-bundle.js'
import { loadPactorModules } from './pactor/load-modules.js'

export { assertClientBundleFresh } from './pactor/client-bundle.js'

declare module 'cordis' {
  interface Context {
    web: WebHostService
  }
}

/** Options for the Cordis web component. */
export interface WebComponentOptions {
  /** Additional scope restriction, shared with the HTTP component. */
  scopePolicy?: ScopePolicy
  /** Server resource roots; defaults to config.web.resourceRoot. */
  root?: string
  /** Pactor module roots to load (package path + id). */
  modules?: ReadonlyArray<{ id: string; root: string }>
  /** Override page resource mapping; otherwise contributions.pages are used. */
  pageResources?: ReadonlyMap<string, string>
  /**
   * Module id -> installed artifact digest, from the deployment lock.
   *
   * Supplied by the application because `@comlino/web` must not depend on
   * `@comlino/extensions`. Used by the client bundle gate to detect a repack at the
   * same version, which changes what the browser runs.
   */
  moduleDigests?: ReadonlyMap<string, string>
}

/**
 * Web component: loads server-side Pactor resources, registers native runtime
 * routes and resolves menus/permissions through ports implemented by Console.
 * It does not import React or Pactor client code.
 */
export function webComponent(options: WebComponentOptions = {}): ComlinoComponentDefinition {
  return {
    id: 'web.host',
    provides: ['web'],
    inject: ['config', 'i18n', 'api'],
    async apply(ctx: Context) {
      const config = ctx.get('config') as ConfigService
      const root = options.root ?? config.config.web?.resourceRoot
      if (!root) throw new Error('Web component requires a resource root')
      const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
      await loader.load(root)
      for (const module of options.modules ?? []) await loader.registerModule(module)
      const snapshot = ctx.get('contributions') as ContributionSnapshot | undefined
      await loadPactorModules(loader, config.root, root, snapshot?.modules ?? [], config.config.web?.modules ?? [])
      // Refuse to start when the built client bundle does not match the modules
      // this process will serve. The frontend embeds module client code at build
      // time while this side discovers modules at runtime, so an install without a
      // rebuild yields pages whose components do not exist in the browser. Failing
      // loudly beats a UI that breaks only when a user navigates.
      //
      // Digests come from the caller: `@comlino/web` must not depend on
      // `@comlino/extensions`, which owns the lock file format.
      if (config.config.web?.clientRoot !== undefined) {
        assertClientBundleFresh(
          config.config.web.clientRoot,
          loader.clientModules(),
          config.root,
          options.moduleDigests ?? new Map()
        )
      }
      const pageResources = options.pageResources ?? new Map(
        (snapshot?.pages ?? []).map((page) => [page.id, page.resource])
      )
      const api = ctx.get('api') as ApiRegistry
      const permissions = {
        effectiveResourceCodes: async (principal: Principal, scope: Scope) => {
          // Public runtime routes must apply the same realm scope ceiling as protected APIs.
          if (!defaultScopePolicy(config.config.application.realm).allows(principal, scope)) return new Set<string>()
          if (options.scopePolicy && !options.scopePolicy.allows(principal, scope)) return new Set<string>()
          const service = ctx.get('iam') as
            | { effectiveResourceCodes(principal: Principal, scope: Scope): Promise<Set<string>> }
            | undefined
          return service ? service.effectiveResourceCodes(principal, scope) : new Set<string>()
        }
      }
      const host = new WebHostService({
        applicationId: config.config.application.id,
        ...(config.config.application.name !== undefined ? { applicationName: config.config.application.name } : {}),
        loader,
        pageResources,
        permissions,
        // Page buttons and data sources resolve back to the resource their API
        // route declares; the registry is the single source of that contract.
        routeAccess: api,
        ...(config.config.web?.defaultLayout !== undefined ? { defaultLayout: config.config.web.defaultLayout } : {}),
        ...(config.config.web?.loginPath !== undefined ? { loginPath: config.config.web.loginPath } : {}),
        ...(config.config.web?.passwordChangePageId !== undefined
          ? { passwordChangePageId: config.config.web.passwordChangePageId }
          : {})
      })
      registerRuntimeEndpoints(api, host)
      const dispose = ctx.provide('web', host)
      return () => dispose()
    }
  }
}
