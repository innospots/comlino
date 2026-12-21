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
  AuthCodes,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  SESSION_RESTRICTIONS,
  type Principal,
  type RequestContext
} from '@comlino/base'
import type { AccessPolicy } from '@comlino/service'
import { PactorResourceLoader, type MenuEntry, type PactorPage, type SitemapEntry } from '../pactor/loader.js'
import { filterPage } from './page-filter.js'

/** Default page id surfaced to sessions that must change their password first. */
export const DEFAULT_PASSWORD_CHANGE_PAGE_ID = 'comlino.admin.change-password'
/** Fallback client route when the password-change page is not in the application sitemap. */
const DEFAULT_PASSWORD_CHANGE_PATH = '/change-password'

/** True when the verified session must change its password before normal use. */
function requiresPasswordChange(context: RequestContext): boolean {
  return (
    context.sessionRestrictions?.includes(SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED) === true
  )
}

/** Optional permission provider; returns resource codes for the current principal/scope. */
export interface PermissionPort {
  /** Return effective resource codes for the current principal and scope. */
  effectiveResourceCodes(principal: Principal, scope: RequestContext['scope']): Promise<ReadonlySet<string>>
}

/**
 * Resolve the access policy declared for one API request.
 *
 * Backed by the `ApiRegistry` in the running application so a page button or a
 * page data source is gated by exactly the resource its endpoint enforces.
 */
export interface RouteAccessPort {
  accessOf(method: string, path: string): AccessPolicy | undefined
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
  auth: {
    loginPath: string
    /** Present and true only for a password-change restricted session. */
    passwordChangeRequired?: boolean
    /** Client route of the password-change page for restricted sessions. */
    passwordChangePath?: string
  }
  layouts: Record<string, unknown>
  pages: SitemapPageRef[]
  menus: MenuEntry[]
  user?: { id: string; username?: string; name?: string; kind?: string }
  permissions?: string[]
  locale?: string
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
  /**
   * Optional route lookup used to gate page buttons/actions and data sources.
   *
   * Missing means any page node that declares `access.requests` is filtered as
   * denied: an unresolved request must never render as an unguarded button.
   */
  routeAccess?: RouteAccessPort
  /** Default layout name; defaults to the first declared layout. */
  defaultLayout?: string
  /** Client login route for anonymous redirects; defaults to `/login`. */
  loginPath?: string
  /**
   * Page id that remains reachable while a session must change its password.
   * Defaults to `comlino.admin.change-password`.
   */
  passwordChangePageId?: string
}

/**
 * Pactor-compatible web host. It serves native sitemap/pages/fragments data;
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
    const restricted = requiresPasswordChange(context)
    const permissions = restricted ? new Set<string>() : await this.permissions(context)
    const anonymous = context.principal.kind === 'anonymous'
    const passwordChangePageId = this.passwordChangePageId()
    const layouts = this.options.loader.layouts()
    const layoutNames = Object.keys(layouts)
    // Visibility combines the sitemap-declared resource, the page's own access
    // declaration, and the contribution-supplied page resource mapping. A page
    // the caller cannot open must not appear in the sitemap at all, otherwise
    // the client renders a menu entry that fails on navigation.
    //
    // Every declared resource must be held: the sitemap can narrow a page's
    // access but never widen it, so a page declared `resource` cannot be exposed
    // by dropping the menu-level resource.
    const required = (id: string, declared?: string): string[] => {
      const page = this.options.loader.page(id)
      const codes = new Set<string>()
      if (page?.access?.type === 'resource') codes.add(page.access.resource)
      const contributed = this.options.pageResources?.get(id)
      if (contributed !== undefined) codes.add(contributed)
      if (declared !== undefined) codes.add(declared)
      return [...codes]
    }
    const visible = (id: string, declared?: string): boolean => {
      const page = this.options.loader.page(id)
      if (!page) return false
      if (restricted) {
        // A restricted session only sees the password-change page and public
        // shell pages (login/errors) that have no resource requirement. Business
        // pages vanish even if the user normally holds their resources.
        if (id === passwordChangePageId) return true
        if (page.access?.type !== 'public') return false
        return required(id, declared).length === 0
      }
      const codes = required(id, declared)
      if (codes.length > 0) {
        if (anonymous) return false
        return codes.every((code) => permissions.has(code))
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
      auth: {
        loginPath: this.options.loginPath ?? '/login',
        ...(restricted
          ? {
              passwordChangeRequired: true,
              passwordChangePath: this.passwordChangePath(passwordChangePageId)
            }
          : {})
      },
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


  /**
   * Load one page and enforce page-level access independently of menus.
   *
   * Page-level access is the union of the page's own `access` declaration and
   * the contribution-supplied {@link WebHostOptions.pageResources} mapping: the
   * mapping may only add a requirement, never relax the declaration.
   */
  async page(id: string, context: RequestContext): Promise<PactorPage> {
    const page = this.options.loader.page(id)
    if (!page) throw new NotFoundError()
    if (requiresPasswordChange(context) && id !== this.passwordChangePageId() && page.access?.type !== 'public') {
      // Restricted sessions may only load the password-change page and public
      // shell pages; resource grants are ignored until the password is changed.
      throw new AuthorizationError(AuthCodes.PASSWORD_CHANGE_REQUIRED)
    }
    if (requiresPasswordChange(context) && id === this.passwordChangePageId()) {
      return this.options.loader.resolveFragments(page)
    }
    const required = new Set<string>()
    if (page.access?.type === 'resource') required.add(page.access.resource)
    const contributed = this.options.pageResources?.get(id)
    if (contributed !== undefined) required.add(contributed)
    if (required.size > 0) {
      // Distinguish "not signed in" (401) from "signed in without the grant"
      // (403) so the client can redirect to login instead of showing 403.
      if (context.principal.kind === 'anonymous') throw new AuthenticationError()
      const permissions = await this.permissions(context)
      for (const resource of required) {
        if (!permissions.has(resource)) throw new AuthorizationError()
      }
    } else if (page.access?.type !== 'public' && context.principal.kind === 'anonymous') {
      // Pages without an explicit public declaration are private by default.
      throw new AuthenticationError()
    }
    return this.options.loader.resolveFragments(page)
  }

  /**
   * Load one page as a `PageResource` envelope after the same authorization as
   * {@link page}.
   *
   * `access` is Comlino's server-side authorization declaration, consumed here
   * and never part of Pactor's page DSL. It is stripped before serialization
   * because the client validates the DSL strictly and would reject the whole
   * page with "must NOT have additional properties". Authorization already
   * happened above, so the client never needs it.
   *
   * The DSL is then narrowed for this caller: buttons/actions whose required
   * resource is missing are removed (or disabled), and a field whitelist trims
   * table columns and form fields. Menu visibility is not authorization, and
   * neither is button visibility: every business API still authorizes.
   */
  async pageResource(id: string, context: RequestContext): Promise<PageResource> {
    const page = await this.page(id, context)
    const { access: _access, ...dsl } = page
    const permissions = requiresPasswordChange(context) ? new Set<string>() : await this.permissions(context)
    const { page: filtered } = filterPage(dsl as Record<string, unknown>, {
      permissions,
      routeAccess: (method, path) => this.options.routeAccess?.accessOf(method, path)
    })
    return {
      id,
      resourceType: 'page',
      version: 1,
      dslVersion: page.dsl,
      schema: filtered as PageResource['schema']
    }
  }

  /**
   * Load one fragment as a `FragmentResource` envelope; unknown ids are 404.
   *
   * Fragments carry no access declaration of their own, so they inherit the
   * caller's identity requirement: an anonymous caller only reaches a fragment
   * that a public page already resolved server-side. Signed-in callers are
   * filtered with the same node rules as pages, so a fragment cannot smuggle a
   * button the page would have hidden.
   */
  async fragmentResource(id: string, context: RequestContext): Promise<FragmentResource> {
    const fragment = this.options.loader.fragment(id)
    if (fragment === undefined) throw new NotFoundError()
    const restricted = requiresPasswordChange(context)
    if (context.principal.kind === 'anonymous' || restricted) {
      const publicOnly = this.publicFragments()
      if (!publicOnly.has(id)) {
        if (restricted) throw new AuthorizationError(AuthCodes.PASSWORD_CHANGE_REQUIRED)
        throw new AuthenticationError()
      }
    }
    const permissions = restricted ? new Set<string>() : await this.permissions(context)
    const { page: filteredFragment } = filterPage(fragment as Record<string, unknown>, {
      permissions,
      routeAccess: (method, path) => this.options.routeAccess?.accessOf(method, path)
    })
    const dsl = fragment as { dsl?: unknown }
    return {
      id,
      resourceType: 'fragment',
      version: 1,
      dslVersion: typeof dsl?.dsl === 'string' ? dsl.dsl : '1.0',
      schema: filteredFragment
    }
  }

  /** Fragments referenced by at least one page that anonymous callers may open. */
  private publicFragments(): ReadonlySet<string> {
    const ids = new Set<string>()
    for (const page of this.options.loader.listPages()) {
      if (page.access?.type !== 'public') continue
      const visit = (node: unknown): void => {
        if (!node || typeof node !== 'object') return
        const record = node as { type?: unknown; props?: unknown; children?: unknown }
        const props = record.props as { id?: unknown } | undefined
        if ((record.type === 'Fragment' || record.type === 'FragmentRef') && typeof props?.id === 'string') {
          ids.add(props.id)
        }
        if (Array.isArray(record.children)) for (const child of record.children) visit(child)
      }
      visit(page.body)
    }
    return ids
  }

  /** Filter sitemap entries by resource permission. */
  async sitemap(context: RequestContext): Promise<SitemapEntry[]> {
    if (requiresPasswordChange(context)) {
      const changePageId = this.passwordChangePageId()
      return this.options.loader
        .sitemapEntries()
        .filter((entry) => entry.id === changePageId || this.options.loader.page(entry.id)?.access?.type === 'public')
    }
    const permissions = await this.permissions(context)
    return this.options.loader
      .sitemapEntries()
      .filter((entry) => !entry.resource || permissions.has(entry.resource))
  }

  /** Configured password-change page id (defaults to the Admin realm page). */
  private passwordChangePageId(): string {
    return this.options.passwordChangePageId ?? DEFAULT_PASSWORD_CHANGE_PAGE_ID
  }

  /** Resolve the client path from the application menu/sitemap for the change page. */
  private passwordChangePath(pageId: string): string {
    const findPath = (entries: ReadonlyArray<MenuEntry>): string | undefined => {
      for (const entry of entries) {
        if (entry.type === 'page' && entry.pageId === pageId && entry.path !== undefined) return entry.path
        if (entry.children !== undefined) {
          const nested = findPath(entry.children)
          if (nested !== undefined) return nested
        }
      }
      return undefined
    }
    return (
      findPath(this.options.loader.menuEntries()) ??
      this.options.loader.sitemapEntries().find((entry) => entry.id === pageId)?.path ??
      DEFAULT_PASSWORD_CHANGE_PATH
    )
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

