/**
 * Pactor-compatible web host.
 *
 * Builds bootstrap payloads, authorizes pages independently from menu visibility,
 * filters sitemap entries by resource permission, and lists registered modules.
 */
import { existsSync } from 'node:fs'
import {
  AuthorizationError,
  NotFoundError,
  type Principal,
  type RequestContext
} from '@comlino/base'
import { PactorResourceLoader, type MenuEntry, type PactorPage, type SitemapEntry } from '../pactor/loader.js'

/** Optional menu provider; it must filter by allowed resource codes. */
export interface NavigationPort {
  visible(allowed: ReadonlySet<string>): Promise<unknown>
}

/** Optional permission provider; returns resource codes for the current principal/scope. */
export interface PermissionPort {
  /** Return effective resource codes for the current principal and scope. */
  effectiveResourceCodes(principal: Principal, scope: RequestContext['scope']): Promise<ReadonlySet<string>>
}

/** Dependencies for one Pactor web host. */
export interface WebHostOptions {
  applicationId: string
  loader: PactorResourceLoader
  /** pageId -> resource code from extension contributions. */
  pageResources?: ReadonlyMap<string, string>
  /** Optional menu provider; missing means empty menus. */
  navigation?: NavigationPort
  /** Optional IAM permission provider; missing means no resources. */
  permissions?: PermissionPort
}

/** Pactor bootstrap payload returned to the client. */
export interface BootstrapResult {
  app: { id: string; name?: string }
  user: {
    id: string
    kind: string
    displayName?: string
    anonymous: boolean
  }
  permissions: string[]
  menus: unknown
  layout: { id: string }
  locale: string
  timezone: string
  modules: Array<{ id: string; pages: number }>
}

/**
 * Pactor-compatible web host. It serves native bootstrap/pages/sitemap data;
 * page authorization is independent from menu visibility and business APIs.
 */
export class WebHostService {
  constructor(private readonly options: WebHostOptions) {}

  /** Resolve effective resource codes; no port means an empty set. */
  async permissions(context: RequestContext): Promise<Set<string>> {
    if (!this.options.permissions) return new Set()
    return new Set(await this.options.permissions.effectiveResourceCodes(context.principal, context.scope))
  }

  /** Build the Pactor bootstrap payload for one request. */
  async bootstrap(context: RequestContext): Promise<BootstrapResult> {
    const permissions = await this.permissions(context)
    const menus = this.options.navigation ? await this.options.navigation.visible(permissions) : []
    return {
      app: { id: this.options.applicationId },
      user: {
        id: context.principal.id,
        kind: context.principal.kind,
        displayName: context.principal.displayName,
        anonymous: context.principal.kind === 'anonymous'
      },
      permissions: [...permissions].sort(),
      menus,
      layout: { id: 'default' },
      locale: context.locale,
      timezone: context.timezone,
      modules: this.options.loader.listModules()
    }
  }

  /** Load one page and enforce page-level access independently of menus. */
  async page(id: string, context: RequestContext): Promise<PactorPage> {
    const page = this.options.loader.page(id)
    if (!page) throw new NotFoundError()
    const resource = page.access?.type === 'resource'
      ? page.access.resource
      : this.options.pageResources?.get(id)
    if (resource) {
      if (context.principal.kind === 'anonymous') throw new AuthorizationError()
      const permissions = await this.permissions(context)
      if (!permissions.has(resource)) throw new AuthorizationError()
    } else if (page.access?.type !== 'public' && context.principal.kind === 'anonymous') {
      // Pages without an explicit public declaration are private by default.
      throw new AuthorizationError()
    }
    return this.options.loader.resolveFragments(page)
  }

  /** Filter sitemap entries by resource permission. */
  async sitemap(context: RequestContext): Promise<SitemapEntry[]> {
    const permissions = await this.permissions(context)
    return this.options.loader
      .sitemapEntries()
      .filter((entry) => !entry.resource || permissions.has(entry.resource))
  }

  /** All loaded page routes, unfiltered (build/check tooling). */
  allPageRoutes(): SitemapEntry[] {
    return this.options.loader.sitemapEntries()
  }

  /** Application-declared menus, unfiltered (build/check tooling). */
  allMenus(): MenuEntry[] {
    return this.options.loader.menuEntries()
  }

  /** Return registered modules for the bootstrap/modules endpoint. */
  modules(): Array<{ id: string; pages: number }> {
    return this.options.loader.listModules()
  }

  /**
   * Read-only static mounts for packed module assets, e.g.
   * `{ prefix: '/modules/<id>/<version>', root: <pkg>/dist-module/assets }`.
   * Paths are produced by the loader from already-validated manifests.
   */
  assetMounts(): Array<{ prefix: string; root: string }> {
    return this.options.loader
      .packedModules()
      .filter((module) => existsSync(module.assetsRoot))
      .map((module) => ({ prefix: module.assetPath, root: module.assetsRoot }))
  }
}
