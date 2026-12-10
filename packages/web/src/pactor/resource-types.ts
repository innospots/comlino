/** One Pactor UI node; props/events are passed through unchanged. */
export interface PactorNode {
  /** Pactor component type, e.g. Page/Table/FragmentRef. */
  type: string
  /** Component props passed through to the client. */
  props?: Record<string, unknown>
  /** Nested child nodes. */
  children?: PactorNode[]
  /** Event bindings passed through to the client. */
  events?: Record<string, unknown>
}

/** Validated Pactor page document. */
export interface PactorPage {
  dsl: '1.0'
  page: {
    id: string
    title?: string
    [key: string]: unknown
  }
  body: PactorNode
  /** Missing access means private (authenticated) by default. */
  access?: { type: 'public' } | { type: 'resource'; resource: string }
  /** Optional page metadata such as path/title. */
  meta?: Record<string, unknown>
  /** Optional Pactor page state/dataSources/i18n/lifecycle are passed through. */
  state?: Record<string, unknown>
  dataSources?: Record<string, unknown>
  i18n?: Record<string, unknown>
  lifecycle?: Record<string, unknown>
  /** Preserve additional Pactor-native fields for the client runtime. */
  [key: string]: unknown
}

/** One sitemap entry; resource is optional and used for filtering. */
export interface SitemapEntry {
  id: string
  path: string
  title?: string
  /** If present, the entry is visible only when this resource is allowed. */
  resource?: string
  /** Module that owns the page; unset for application-owned pages. */
  moduleId?: string
}

/**
 * One menu entry, shaped to feed `@pactor-app/router`'s MenuRegistry directly
 * (id/type/title/icon/order/path/pageId/hidden/activeMenu/children).
 *
 * `resource` is the Comlino extension: a resource code that gates visibility.
 * Menus never authorize: the page endpoint still checks access independently.
 */
export interface MenuEntry {
  id: string
  type: 'group' | 'page' | 'link'
  title: string
  icon?: string
  /** Presentation order; taken from `order` or `sortOrder`. */
  order?: number
  path?: string
  /** Global page id: `<moduleId>:<pageId>` for modules, plain id otherwise. */
  pageId?: string
  resource?: string
  /**
   * Reachable without signing in.
   *
   * The client guard (`defaultSitemapGuard`) redirects to `auth.loginPath`
   * whenever an anonymous request matches a menu entry without `public: true`,
   * so the server must set this for entries backed by a `public` page. Omitting
   * it makes every anonymous visit look unauthorized even when the page itself
   * is public.
   */
  public?: boolean
  /**
   * Layout name for this entry (`layouts` key). Falls back to the sitemap-level
   * default. Pages with their own shell (login, error pages) need this.
   */
  layout?: string
  hidden?: boolean
  activeMenu?: string
  external?: boolean
  disabled?: boolean
  badge?: string | number
  children?: MenuEntry[]
}

/** Resources collected by a loader. */
export interface LoadedResources {
  /** Loaded pages by global page id. */
  pages: Map<string, PactorPage>
  /** Filtered/native sitemap entries. */
  sitemap: SitemapEntry[]
  /** Declared menus (application-owned sitemap only). */
  menus: MenuEntry[]
  /** Layout definitions by id. */
  layouts: Map<string, unknown>
  /** Fragment definitions by id. */
  fragments: Map<string, unknown>
  /** Source file paths visited by the loader. */
  files: string[]
}

/** Invalid or unsafe Pactor resource. */
export class ResourceValidationError extends Error {
  constructor(message: string, readonly path?: string) {
    super(message)
    this.name = 'ResourceValidationError'
  }
}
