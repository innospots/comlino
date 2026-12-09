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
import { join, resolve } from 'node:path'
import type { Principal, Scope } from '@comlino/base'
import type { ComlinoComponentDefinition, ContributionSnapshot } from '@comlino/core/runtime'
import { resolveInstalledPackage } from '@comlino/core/installed'
import {
  CLIENT_MANIFEST_FILE,
  describeMismatch,
  diffModules,
  readClientManifest
} from '@comlino/core/installed'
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
 * Fail closed when the built client bundle does not match the served modules.
 *
 * Exported for tests: this is the guard that turns a silent "module installed but
 * frontend not rebuilt" situation into a startup error.
 *
 * `digests` maps module id to the artifact digest currently installed. Without
 * them a repack at the same version would pass the check while shipping different
 * bytes to the browser.
 */
export function assertClientBundleFresh(
  clientRoot: string,
  servedModules: ReadonlyArray<{ id: string; version: string }>,
  appRoot: string,
  digests: ReadonlyMap<string, string> = new Map()
): void {
  const manifest = readClientManifest(clientRoot)
  if (manifest === undefined) {
    throw new Error(
      `Client bundle manifest is missing: ${join(clientRoot, CLIENT_MANIFEST_FILE)}. ` +
        'Build the frontend before starting a server that serves it.'
    )
  }
  // Only packed modules carry a version the bundle records; entries without a
  // resolved version are skipped rather than reported as stale.
  const enabled = servedModules
    .filter((module) => module.version !== '0.0.0')
    .map((module) => ({
      id: module.id,
      version: module.version,
      ...(digests.get(module.id) !== undefined ? { digest: digests.get(module.id)! } : {})
    }))
  const mismatches = diffModules(manifest.modules, enabled)
  if (mismatches.length === 0) return
  throw new Error(
    describeMismatch(mismatches, `"pnpm build" in ${appRoot}`)
  )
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
      const requireFromApp = createRequire(join(config.root, 'package.json'))
      // `require.resolve('<pkg>/package.json')` fails for packages that declare
      // an `exports` map without exposing `./package.json` — every packed Pactor
      // module looks like that. Fall back to a node_modules walk.
      const resolvePackage = (name: string): string | undefined =>
        resolveInstalledPackage(name, { appRoot: config.root, requireFromApp })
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
        ...(config.config.web?.loginPath !== undefined ? { loginPath: config.config.web.loginPath } : {})
      })
      // Pactor-native runtime endpoints. These are the defaults that
      // `@pactor-app/app`'s SitemapApp calls, so the client needs no mapping.
      api.register({
        id: 'runtime.sitemap',
        method: 'GET',
        path: '/api/sitemap',
        access: { type: 'public' },
        responseMode: 'native',
        handler: async (request: RouteRequest) => host.mergedSitemap(request.context)
      })
      api.register({
        id: 'runtime.pages.get',
        method: 'GET',
        path: '/api/pages/:id',
        access: { type: 'public' },
        responseMode: 'native',
        handler: async (request: RouteRequest) =>
          host.pageResource((request.params as { id: string }).id, request.context)
      })
      api.register({
        id: 'runtime.fragments.get',
        method: 'GET',
        path: '/api/fragments/:id',
        access: { type: 'public' },
        responseMode: 'native',
        handler: async (request: RouteRequest) =>
          host.fragmentResource((request.params as { id: string }).id, request.context)
      })
      const dispose = ctx.provide('web', host)
      return () => dispose()
    }
  }
}
