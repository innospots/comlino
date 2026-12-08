/**
 * Cordis web component.
 *
 * Loads server YAML and configured Pactor modules, then registers the native
 * runtime routes. Console navigation/IAM are optional ports; missing ports degrade
 * to empty menus/permissions rather than bypassing page authorization.
 */
import type { Context } from 'cordis'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import type { Principal, Scope } from '@comlino/base'
import type { ComlinoComponentDefinition, ContributionSnapshot } from '@comlino/core/runtime'
import type { ConfigService } from '@comlino/core/config'
import type { I18nService } from '@comlino/core/i18n'
import { ApiRegistry, type RouteRequest } from '@comlino/service'
import { PactorResourceLoader } from './pactor/loader.js'
import { WebHostService } from './host/service.js'

declare module 'cordis' {
  interface Context {
    web: WebHostService
  }
}

/** Options for the Cordis web component. */
export interface WebComponentOptions {
  /** Server resource roots; defaults to config.web.resourceRoot. */
  root?: string
  /** Pactor module roots to load (package path + id). */
  modules?: ReadonlyArray<{ id: string; root: string }>
  /** Override page resource mapping; otherwise contributions.pages are used. */
  pageResources?: ReadonlyMap<string, string>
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
      const require = createRequire(join(config.root, 'package.json'))
      const resolvePackage = (name: string): string | undefined => {
        try {
          return dirname(require.resolve(`${name}/package.json`))
        } catch {
          return undefined
        }
      }
      // Module sources, in declaration order: extension contributions first
      // (an artifact decides what it ships), then the application config.
      // A missing optional package is left to the build report; a present but
      // invalid one fails startup rather than silently disappearing.
      // Deduplicate on the resolved directory so a package declared by both an
      // extension and the config is loaded once.
      const registered = new Set<string>()
      const register = async (id: string, moduleRoot: string | undefined, expectedId?: string): Promise<void> => {
        if (!moduleRoot || !existsSync(moduleRoot)) return
        const key = resolve(moduleRoot)
        if (registered.has(key)) return
        await loader.registerModule({ id, root: key, ...(expectedId !== undefined ? { expectedId } : {}) })
        registered.add(key)
      }
      for (const contributed of snapshot?.modules ?? []) {
        const moduleRoot =
          contributed.resolvedPath ??
          (contributed.path !== undefined ? resolve(root, contributed.path) : undefined) ??
          (contributed.package !== undefined ? resolvePackage(contributed.package) : undefined)
        // A `path` reference declares the module id directly, so a packed
        // manifest must agree with it. A `package` reference names an npm
        // package, whose manifest id legitimately differs from the package name.
        await register(contributed.id, moduleRoot, contributed.path !== undefined ? contributed.id : undefined)
      }
      for (const moduleId of config.config.web?.modules ?? []) {
        await register(moduleId, resolvePackage(moduleId))
      }
      const pageResources = options.pageResources ?? new Map(
        (snapshot?.pages ?? []).map((page) => [page.id, page.resource])
      )
      const navigation = {
        visible: async (allowed: ReadonlySet<string>) => {
          const service = ctx.get('navigation') as
            | { visible(resources: ReadonlySet<string>): Promise<unknown> }
            | undefined
          return service ? service.visible(allowed) : []
        }
      }
      const permissions = {
        effectiveResourceCodes: async (principal: Principal, scope: Scope) => {
          const service = ctx.get('iam') as
            | { effectiveResourceCodes(principal: Principal, scope: Scope): Promise<Set<string>> }
            | undefined
          return service ? service.effectiveResourceCodes(principal, scope) : new Set<string>()
        }
      }
      const host = new WebHostService({
        applicationId: config.config.application.id,
        loader,
        pageResources,
        navigation,
        permissions
      })
      const api = ctx.get('api') as ApiRegistry
      api.register({
        id: 'runtime.bootstrap',
        method: 'GET',
        path: '/api/runtime/bootstrap',
        access: { type: 'public' },
        responseMode: 'native',
        handler: async (request: RouteRequest) => host.bootstrap(request.context)
      })
      api.register({
        id: 'runtime.pages.get',
        method: 'GET',
        path: '/api/runtime/pages/:id',
        access: { type: 'public' },
        responseMode: 'native',
        handler: async (request: RouteRequest) => host.page((request.params as { id: string }).id, request.context)
      })
      api.register({
        id: 'runtime.sitemap',
        method: 'GET',
        path: '/api/runtime/sitemap',
        access: { type: 'public' },
        responseMode: 'native',
        handler: async (request: RouteRequest) => host.sitemap(request.context)
      })
      api.register({
        id: 'runtime.modules',
        method: 'GET',
        path: '/api/runtime/modules',
        access: { type: 'authenticated' },
        responseMode: 'native',
        handler: () => host.modules()
      })
      const dispose = ctx.provide('web', host)
      return () => dispose()
    }
  }
}
