/**
 * Pactor-compatible web host.
 *
 * Aggregates the client sitemap (pages + application menus + layouts), serves
 * page/fragment envelopes with independent page authorization, and exposes
 * packed-module asset mounts. Menus come from the application `sitemap.yaml`
 * only; modules never contribute navigation.
 */
import { existsSync } from 'node:fs'
import {
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  type Principal,
  type RequestContext
} from '@comlino/base'
import { PactorResourceLoader, type MenuEntry, type PactorPage, type SitemapEntry } from '../pactor/loader.js'

/** Optional permission provider; returns resource codes for the current principal/scope. */
export interface PermissionPort {
  /** Return effective resource codes for the current principal and scope. */
  effectiveResourceCodes(principal: Principal, scope: RequestContext['scope']): Promise<ReadonlySet<string>>
}

/** One Pactor page entry in the aggregated sitemap (DSL loaded separately). */
export interface SitemapPageRef {
  id: string
  path: string
  title?: string
  /** Monotonic version for the client's `id@version` cache key. */
  version: number
}

/**
 * `PageResource` envelope expected by `@pactor-app/app`'s sitemap loader.
 * The DSL document lives under `schema`, not at the top level.
 */
export interface PageResource {
  id: string
  resourceType: 'page'
  version: number
  dslVersion: string
  schema: PactorPage
}

/** `FragmentResource` envelope; layout/fragment DSL travels under `schema`. */
export interface FragmentResource {
  id: string
  resourceType: 'fragment'
  version: number
  dslVersion: string
  schema: unknown
}

/** Aggregated sitemap payload consumed by the Pactor client runtime. */
export interface SitemapResource {
  id: string
  resourceType: 'sitemap'
  version: number
  dslVersion: string
  app: { id?: string; name?: string }
  /** Default layout name; must exist in `layouts`. */
  layout: string
  auth: { loginPath: string }
  layouts: Record<string, unknown>
  pages: SitemapPageRef[]
  menus: MenuEntry[]
  user?: { id: string; username?: string; name?: string; kind?: string }
  permissions?: string[]
  locale?: string
}

/** Optional permission provider; returns resource codes for the current principal/scope. */
export interface PermissionPort {
  /** Return effective resource codes for the current principal and scope. */
  effectiveResourceCodes(principal: Principal, scope: RequestContext['scope']): Promise<ReadonlySet<string>>
}

/**
 * Filter a menu tree by page visibility and effective resources.
 *
 * Semantics (deliberately not menu-based authorization):
 * - a menu with `resource` is visible only when the principal holds it;
 * - a `page` menu follows its target page's visibility (unknown page → hidden);
 * - a `group` survives only when at least one child survives;
 * - a `link` without resource requires an authenticated principal.
 *
 * Surviving entries also carry `public: true` when their target page is
 * reachable without signing in. The client guard uses that flag to decide
 * whether to redirect anonymous visitors to the login route, so it must be
 * derived from the page's access declaration rather than hand-written in the
 * sitemap.
 */
export function filterMenus(
  menus: MenuEntry[],
  visiblePages: ReadonlySet<string>,
  permissions: ReadonlySet<string>,
  authenticated = true,
  isPublicPage: (pageId: string) => boolean = () => false
): MenuEntry[] {
  const visit = (menu: MenuEntry): MenuEntry | undefined => {
    if (menu.resource !== undefined && !permissions.has(menu.resource)) return undefined
    if (menu.type === 'page' && menu.pageId !== undefined) {
      if (!visiblePages.has(menu.pageId)) return undefined
    } else if (menu.type === 'link' && menu.resource === undefined && !authenticated) {
      return undefined
    }
    const publicPage = menu.pageId !== undefined && isPublicPage(menu.pageId)
    const marked: MenuEntry = publicPage ? { ...menu, public: true } : { ...menu }
    if (menu.children !== undefined) {
      const children = menu.children
        .map(visit)
        .filter((child): child is MenuEntry => child !== undefined)
      if (children.length === 0) return undefined
      return { ...marked, children }
    }
    return marked
  }
  return menus.map(visit).filter((menu): menu is MenuEntry => menu !== undefined)
}

/** Dependencies for one Pactor web host. */
export interface WebHostOptions {
  applicationId: string
  /** Human-readable application name for the client brand area. */
  applicationName?: string
  loader: PactorResourceLoader
  /** pageId -> resource code from extension contributions. */
  pageResources?: ReadonlyMap<string, string>
  /** Optional IAM permission provider; missing means no resources. */
  permissions?: PermissionPort
  /** Default layout name; defaults to the first declared layout. */
  defaultLayout?: string
  /** Client login route for anonymous redirects; defaults to `/login`. */
  loginPath?: string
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

  /**
   * Aggregated sitemap consumed by the Pactor client runtime.
   *
   * Pages come from the application resource root plus every registered packed
   * module. Menus come from the application `sitemap.yaml` only (modules never
   * contribute menus) and are filtered by the caller's effective resources.
   * Page DSL is never inlined: the client fetches `/api/pages/:id` per route.
   */
  async mergedSitemap(context: RequestContext): Promise<SitemapResource> {
    const permissions = await this.permissions(context)
    const anonymous = context.principal.kind === 'anonymous'
    const layouts = this.options.loader.layouts()
    const layoutNames = Object.keys(layouts)
    // Visibility combines the sitemap-declared resource, the page's own access
    // declaration, and the contribution-supplied page resource mapping. A page
    // the caller cannot open must not appear in the sitemap at all, otherwise
    // the client renders a menu entry that fails on navigation.
    const visible = (id: string, declared?: string): boolean => {
      const page = this.options.loader.page(id)
      if (!page) return false
      const resource =
        page.access?.type === 'resource'
          ? page.access.resource
          : this.options.pageResources?.get(id) ?? declared
      if (resource !== undefined) {
        if (anonymous) return false
        return permissions.has(resource)
      }
      return page.access?.type === 'public' || !anonymous
    }
    const pages = this.options.loader
      .sitemapEntries()
      .filter((entry) => visible(entry.id, entry.resource))
      .map((entry) => ({
        id: entry.id,
        path: entry.path,
        ...(entry.title !== undefined ? { title: entry.title } : {}),
        version: 1
      }))
    const visiblePages = new Set(pages.map((page) => page.id))
    // `public` on a menu entry drives the client's anonymous redirect, so derive
    // it from the target page's access declaration.
    const isPublicPage = (pageId: string): boolean => {
      const page = this.options.loader.page(pageId)
      return page?.access?.type === 'public'
    }
    const menus = filterMenus(
      this.options.loader.menuEntries(),
      visiblePages,
      permissions,
      !anonymous,
      isPublicPage
    )
    const defaultLayout =
      this.options.defaultLayout !== undefined && layouts[this.options.defaultLayout] !== undefined
        ? this.options.defaultLayout
        : (layoutNames[0] ?? 'default')
    return {
      id: this.options.applicationId,
      resourceType: 'sitemap',
      version: 1,
      dslVersion: '1.0',
      app: {
        id: this.options.applicationId,
        ...(this.options.applicationName !== undefined ? { name: this.options.applicationName } : {})
      },
      layout: defaultLayout,
      auth: { loginPath: this.options.loginPath ?? '/login' },
      layouts,
      pages,
      menus,
      ...(anonymous
        ? {}
        : {
            user: {
              id: context.principal.id,
              kind: context.principal.kind,
              ...(context.principal.displayName !== undefined ? { name: context.principal.displayName } : {})
            },
            permissions: [...permissions].sort()
          }),
      locale: context.locale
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
      // Distinguish "not signed in" (401) from "signed in without the grant"
      // (403) so the client can redirect to login instead of showing 403.
      if (context.principal.kind === 'anonymous') throw new AuthenticationError()
      const permissions = await this.permissions(context)
      if (!permissions.has(resource)) throw new AuthorizationError()
    } else if (page.access?.type !== 'public' && context.principal.kind === 'anonymous') {
      // Pages without an explicit public declaration are private by default.
      throw new AuthenticationError()
    }
    return this.options.loader.resolveFragments(page)
  }

  /**
   * Load one page as a `PageResource` envelope after the same authorization as
   * {@link page}. The Pactor client loader reads the DSL from `schema`.
   */
  /**
   * Load one page as a `PageResource` envelope after the same authorization as
   * {@link page}.
   *
   * `access` is Comlino's server-side authorization declaration, consumed here
   * and never part of Pactor's page DSL. It is stripped before serialization
   * because the client validates the DSL strictly and would reject the whole
   * page with "must NOT have additional properties". Authorization already
   * happened above, so the client never needs it.
   */
  async pageResource(id: string, context: RequestContext): Promise<PageResource> {
    const page = await this.page(id, context)
    const { access: _access, ...dsl } = page
    return {
      id,
      resourceType: 'page',
      version: 1,
      dslVersion: page.dsl,
      schema: dsl as PageResource['schema']
    }
  }

  /** Load one fragment as a `FragmentResource` envelope; unknown ids are 404. */
  fragment(id: string): FragmentResource {
    const fragment = this.options.loader.fragment(id)
    if (fragment === undefined) throw new NotFoundError()
    const dsl = fragment as { dsl?: unknown }
    return {
      id,
      resourceType: 'fragment',
      version: 1,
      dslVersion: typeof dsl?.dsl === 'string' ? dsl.dsl : '1.0',
      schema: fragment
    }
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

  /** All declared layouts keyed by name, as raw DSL documents. */
  layouts(): Record<string, unknown> {
    return this.options.loader.layouts()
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
