/**
 * Pactor YAML resource loading and validation.
 *
 * Reads only server-side YAML from configured roots, validates DSL/page/node
 * structure with path/symlink/depth limits, registers native modules, and resolves
 * fragment references. Client JavaScript is never fetched remotely.
 */
import { lstat, readFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import {
  hasPackedModule,
  joinModulePath,
  readPackedModule,
  type PackedModule
} from './module-pack.js'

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

const PAGE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/
/**
 * Menu/page-id references may name a packed module page, whose global id is
 * `<moduleId>:<pageId>`. Each half is a plain id; a local id never has a colon.
 */
const SITEMAP_PAGE_REF_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}(:[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95})?$/
const RESOURCE_CODE_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/

function safeRoot(root: string): string {
  return resolve(root)
}

async function assertDirectory(path: string, label: string): Promise<void> {
  let info
  try {
    info = await lstat(path)
  } catch {
    throw new ResourceValidationError(`${label} does not exist: ${path}`, path)
  }
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new ResourceValidationError(`${label} must be a real directory: ${path}`, path)
  }
}

async function assertRegularFile(path: string, label: string): Promise<void> {
  let info
  try {
    info = await lstat(path)
  } catch {
    throw new ResourceValidationError(`${label} does not exist: ${path}`, path)
  }
  if (info.isSymbolicLink() || !info.isFile()) {
    throw new ResourceValidationError(`${label} must be a real file: ${path}`, path)
  }
}

function normalizeSitemapPath(value: string, path: string): string {
  if (!value.startsWith('/') || value.includes('?') || value.includes('#')) {
    throw new ResourceValidationError('Sitemap path must be an absolute path without query/hash', path)
  }
  if (value.split('/').includes('..')) {
    throw new ResourceValidationError('Sitemap path must not contain traversal', path)
  }
  return value.length > 1 ? value.replace(/\/+$/, '') : '/'
}

function assertInside(root: string, path: string): string {
  const absolute = resolve(root, path)
  const rel = relative(root, absolute)
  if (rel.startsWith('..') || resolve(root, path) === root) {
    throw new ResourceValidationError(`Resource path escapes root: ${path}`, path)
  }
  return absolute
}

function validatePage(value: unknown, path: string): PactorPage {
  if (!value || typeof value !== 'object') throw new ResourceValidationError('Page must be an object', path)
  const page = value as Record<string, unknown>
  if (page.dsl !== '1.0') throw new ResourceValidationError('Unsupported Pactor DSL version', path)
  const header = page.page as Record<string, unknown> | undefined
  if (!header || typeof header.id !== 'string' || !header.id.trim()) {
    throw new ResourceValidationError('Page requires page.id', path)
  }
  if (!PAGE_ID_PATTERN.test(header.id)) {
    throw new ResourceValidationError('Invalid page id', path)
  }
  if (header.title !== undefined && typeof header.title !== 'string') {
    throw new ResourceValidationError('Page title must be a string', path)
  }
  const body = page.body as Record<string, unknown> | undefined
  if (!body || typeof body !== 'object' || typeof body.type !== 'string') {
    throw new ResourceValidationError('Page requires a body node with type', path)
  }
  validateNode(body, path, 0)
  if (page.meta !== undefined && (!page.meta || typeof page.meta !== 'object' || Array.isArray(page.meta))) {
    throw new ResourceValidationError('Page meta must be an object', path)
  }
  const meta = page.meta as Record<string, unknown> | undefined
  if (meta?.path !== undefined) {
    if (typeof meta.path !== 'string') throw new ResourceValidationError('Page meta.path must be a string', path)
    normalizeSitemapPath(meta.path, path)
  }
  if (page.access) {
    const access = page.access as Record<string, unknown>
    if (access.type !== 'public' && access.type !== 'resource') {
      throw new ResourceValidationError('Invalid page access declaration', path)
    }
    if (access.type === 'resource' && (typeof access.resource !== 'string' || !RESOURCE_CODE_PATTERN.test(access.resource))) {
      throw new ResourceValidationError('Page resource access requires a valid resource code', path)
    }
  }
  return {
    ...page,
    dsl: '1.0',
    page: { ...header, id: header.id },
    body: body as unknown as PactorNode,
    access: page.access as PactorPage['access'],
    meta: page.meta as Record<string, unknown> | undefined
  } as PactorPage
}

function validateNode(node: Record<string, unknown>, path: string, depth: number): void {
  if (depth > 128) throw new ResourceValidationError('Page tree is too deep', path)
  if (typeof node.type !== 'string' || !node.type) throw new ResourceValidationError('Node requires type', path)
  const children = node.children
  if (children !== undefined) {
    if (!Array.isArray(children)) throw new ResourceValidationError('Node children must be an array', path)
    for (const child of children) {
      if (!child || typeof child !== 'object') throw new ResourceValidationError('Child node must be an object', path)
      validateNode(child as Record<string, unknown>, path, depth + 1)
    }
  }
  if (node.props !== undefined && (typeof node.props !== 'object' || Array.isArray(node.props))) {
    throw new ResourceValidationError('Node props must be an object', path)
  }
}

async function walkYaml(root: string, directory: string, result: string[]): Promise<void> {
  const absolute = assertInside(root, directory)
  for (const file of await collectYamlFiles(absolute)) result.push(file)
}

/** Collect YAML files under a directory that is itself the walk root. */
async function collectYamlFiles(directory: string): Promise<string[]> {
  const absoluteRoot = resolve(directory)
  const info = await lstat(absoluteRoot)
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new ResourceValidationError(`Resource directory is not a real directory: ${absoluteRoot}`, absoluteRoot)
  }
  const files: string[] = []
  const walk = async (current: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isSymbolicLink()) throw new ResourceValidationError(`Symlink is not allowed in resources: ${full}`, full)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && /\.(ya?ml)$/i.test(entry.name)) files.push(full)
    }
  }
  await walk(absoluteRoot)
  return files
}

/**
 * Pactor-native resource loader. Only server-side YAML is read here; client
 * JavaScript is built/imported separately and is never fetched remotely.
 */
export class PactorResourceLoader {
  private readonly pages = new Map<string, PactorPage>()
  private readonly layoutMap = new Map<string, unknown>()
  private readonly fragments = new Map<string, unknown>()
  private readonly sitemap: SitemapEntry[] = []
  private menus: MenuEntry[] = []
  /**
   * Menus contributed by installed modules, kept separate from the application's.
   *
   * Merged on read (`menuEntries()`) rather than at load time: the application
   * sitemap may be loaded before or after a module, and the app must win when both
   * describe the same page, so the merge has to happen once both are known.
   */
  private readonly moduleMenus: MenuEntry[] = []
  private readonly modules = new Map<string, { id: string; pages: string[] }>()
  private readonly packed = new Map<string, PackedModule>()

  constructor(private readonly options: { allowPagesWithoutSitemap?: boolean } = {}) {}

  /** Load pages, sitemap, layouts and fragments from one server resource root. */
  async load(root: string): Promise<void> {
    const absoluteRoot = safeRoot(root)
    await assertDirectory(absoluteRoot, 'Web resource root')
    const pageDirs = [
      join(absoluteRoot, 'pages'),
      join(absoluteRoot, 'yaml', 'pages'),
      join(absoluteRoot, 'src', 'server', 'yaml', 'pages'),
      join(absoluteRoot, 'module', 'yaml', 'pages')
    ].filter((dir) => existsSync(dir))
    for (const directory of pageDirs) {
      const files: string[] = []
      await walkYaml(absoluteRoot, directory, files)
      for (const file of files.sort()) {
        const parsed = parseYaml(await readFile(file, 'utf8')) as unknown
        const page = validatePage(parsed, file)
        if (this.pages.has(page.page.id)) {
          throw new ResourceValidationError(`Duplicate page id: ${page.page.id}`, file)
        }
        this.pages.set(page.page.id, page)
      }
    }
    const sitemapCandidates = [
      join(absoluteRoot, 'sitemap.yaml'),
      join(absoluteRoot, 'yaml', 'sitemap.yaml'),
      join(absoluteRoot, 'src', 'server', 'yaml', 'sitemap.yaml')
    ]
    const sitemapFile = sitemapCandidates.find((path) => existsSync(path))
    if (sitemapFile) {
      await this.loadSitemapFile(sitemapFile)
    } else if (this.pages.size > 0) {
      for (const page of this.pages.values()) {
        const rawPath = typeof page.meta?.path === 'string' ? page.meta.path : `/${page.page.id}`
        const path = normalizeSitemapPath(rawPath, page.page.id)
        if (this.sitemap.some((entry) => entry.id === page.page.id || entry.path === path)) {
          throw new ResourceValidationError(`Duplicate sitemap entry: ${page.page.id} (${path})`, page.page.id)
        }
        this.sitemap.push({ id: page.page.id, path, title: page.page.title })
      }
    }
    if (!this.options.allowPagesWithoutSitemap && this.sitemap.length === 0) {
      throw new ResourceValidationError('No sitemap or pages found', absoluteRoot)
    }
    await this.loadAuxiliary(absoluteRoot, 'layouts', this.layoutMap)
    await this.loadAuxiliary(absoluteRoot, 'fragments', this.fragments)
  }

  private async loadSitemapFile(path: string, options: { menus: boolean; moduleId?: string; basePath?: string } = { menus: true }): Promise<void> {
    await assertRegularFile(path, 'Sitemap')
    const parsed = parseYaml(await readFile(path, 'utf8')) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ResourceValidationError('Sitemap must be an object', path)
    }
    const record = parsed as { pages?: unknown; entries?: unknown; menus?: unknown }
    const rawEntries = record.pages ?? record.entries ?? []
    if (!Array.isArray(rawEntries)) throw new ResourceValidationError('Sitemap pages must be an array', path)
    const entries = rawEntries as Array<Record<string, unknown>>
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new ResourceValidationError('Sitemap entry must be an object', path)
      }
      if (typeof entry.id !== 'string' || !PAGE_ID_PATTERN.test(entry.id) || typeof entry.path !== 'string') {
        throw new ResourceValidationError('Sitemap entry requires a valid id and path', path)
      }
      const normalizedPath = normalizeSitemapPath(entry.path, path)
      if (entry.resource !== undefined && typeof entry.resource !== 'string') {
        throw new ResourceValidationError('Sitemap resource must be a string', path)
      }
      if (entry.title !== undefined && typeof entry.title !== 'string') {
        throw new ResourceValidationError('Sitemap title must be a string', path)
      }
      const resource = entry.resource as string | undefined
      if (resource !== undefined && !RESOURCE_CODE_PATTERN.test(resource)) {
        throw new ResourceValidationError(`Invalid sitemap resource code: ${resource}`, path)
      }
      const moduleId = options.moduleId
      const id = moduleId ? `${moduleId}:${entry.id}` : entry.id
      const publicPath = options.basePath ? joinModulePath(options.basePath, normalizedPath) : normalizedPath
      if (this.sitemap.some((existing) => existing.id === id || existing.path === publicPath)) {
        throw new ResourceValidationError(`Duplicate sitemap entry: ${id} (${publicPath})`, path)
      }
      this.sitemap.push({
        id,
        path: publicPath,
        title: typeof entry.title === 'string' ? entry.title : undefined,
        resource,
        ...(moduleId ? { moduleId } : {})
      })
    }
    // Menus contributed by a module are collected separately and merged once the
    // application sitemap is known (the app's entry wins for the same page).
    if (record.menus !== undefined && record.menus !== null) {
      if (!Array.isArray(record.menus)) throw new ResourceValidationError('Sitemap menus must be an array', path)
      if (!options.menus) {
        this.moduleMenus.push(
          ...this.parseMenus(record.menus as unknown[], path, {
            ...(options.moduleId !== undefined ? { moduleId: options.moduleId } : {}),
            ...(options.basePath !== undefined ? { basePath: options.basePath } : {})
          })
        )
      } else {
        this.menus = this.parseMenus(record.menus as unknown[], path)
      }
    }
  }

  /**
   * Validate and normalize a menu tree; ids must be unique within the tree.
   *
   * A module's menus are namespaced like its pages: the entry id becomes
   * `<moduleId>:<id>` and a `pageId` reference is rewritten to the global page id,
   * so two modules (or a module and the app) can declare the same local id without
   * colliding. `basePath` prefixes a declared `path`, matching how the module's
   * page routes are mounted.
   */
  private parseMenus(
    raw: unknown[],
    path: string,
    options: { moduleId?: string; basePath?: string } = {}
  ): MenuEntry[] {
    const seen = new Set<string>()
    const visit = (item: unknown, depth: number): MenuEntry => {
      if (depth > 32) throw new ResourceValidationError('Menu tree is too deep', path)
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new ResourceValidationError('Menu entry must be an object', path)
      }
      const record = item as Record<string, unknown>
      if (typeof record.id !== 'string' || !record.id.trim()) {
        throw new ResourceValidationError('Menu entry requires an id', path)
      }
      if (seen.has(record.id)) throw new ResourceValidationError(`Duplicate menu id: ${record.id}`, path)
      seen.add(record.id)
      const globalId = options.moduleId ? `${options.moduleId}:${record.id}` : record.id
      const type = record.type ?? 'page'
      if (type !== 'group' && type !== 'page' && type !== 'link') {
        throw new ResourceValidationError(`Menu type must be group/page/link: ${String(type)}`, path)
      }
      const title = typeof record.title === 'string' ? record.title : undefined
      if (title === undefined) throw new ResourceValidationError(`Menu ${record.id} requires a title`, path)
      const resource = typeof record.resource === 'string' ? record.resource : undefined
      if (resource !== undefined && !RESOURCE_CODE_PATTERN.test(resource)) {
        throw new ResourceValidationError(`Invalid menu resource code: ${resource}`, path)
      }
      const rawPageId = typeof record.pageId === 'string' ? record.pageId : undefined
      if (rawPageId !== undefined && !SITEMAP_PAGE_REF_PATTERN.test(rawPageId)) {
        throw new ResourceValidationError(`Invalid menu pageId: ${rawPageId}`, path)
      }
      // Only packed modules namespace their page ids (see registerPackedModule);
      // a plain resource package keeps the ids it declares.
      const pageId =
        rawPageId !== undefined && options.moduleId !== undefined && options.basePath !== undefined
          ? `${options.moduleId}:${rawPageId}`
          : rawPageId
      const rawPath = typeof record.path === 'string' ? record.path : undefined
      const declaredPath =
        rawPath !== undefined && options.basePath !== undefined
          ? joinModulePath(options.basePath, normalizeSitemapPath(rawPath, path))
          : rawPath
      const children = Array.isArray(record.children)
        ? record.children.map((child) => visit(child, depth + 1))
        : undefined
      if (type === 'group' && (children === undefined || children.length === 0)) {
        throw new ResourceValidationError(`Menu group ${record.id} requires children`, path)
      }
      const order =
        typeof record.order === 'number'
          ? record.order
          : typeof record.sortOrder === 'number'
            ? record.sortOrder
            : undefined
      return {
        id: globalId,
        type,
        title,
        ...(typeof record.icon === 'string' ? { icon: record.icon } : {}),
        ...(order !== undefined ? { order } : {}),
        ...(declaredPath !== undefined ? { path: normalizeSitemapPath(declaredPath, path) } : {}),
        ...(pageId !== undefined ? { pageId } : {}),
        ...(resource !== undefined ? { resource } : {}),
        ...(record.hidden === true ? { hidden: true } : {}),
        ...(typeof record.layout === 'string' ? { layout: record.layout } : {}),
        ...(typeof record.activeMenu === 'string' ? { activeMenu: record.activeMenu } : {}),
        ...(record.external === true ? { external: true } : {}),
        ...(record.disabled === true ? { disabled: true } : {}),
        ...(typeof record.badge === 'string' || typeof record.badge === 'number' ? { badge: record.badge } : {}),
        ...(children !== undefined ? { children } : {})
      }
    }
    return raw.map((item) => visit(item, 0))
  }

  private async loadAuxiliary(root: string, name: 'layouts' | 'fragments', target: Map<string, unknown>): Promise<void> {
    const directories = [join(root, name), join(root, 'yaml', name), join(root, 'src', 'server', 'yaml', name)].filter((dir) =>
      existsSync(dir)
    )
    for (const directory of directories) {
      const files: string[] = []
      await walkYaml(root, directory, files)
      for (const file of files.sort()) {
        const parsed = parseYaml(await readFile(file, 'utf8')) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new ResourceValidationError(`${name} entry must be an object`, file)
        }
        const record = parsed as { id?: unknown }
        if (record.id !== undefined && (typeof record.id !== 'string' || !record.id.trim())) {
          throw new ResourceValidationError(`${name} id must be a non-empty string`, file)
        }
        const declared = record.id as string | undefined
        const fileId = relative(directory, file).replace(/\.ya?ml$/i, '')
        // Pactor layout files are conventionally `<name>.layout.yaml` while the
        // sitemap references the layout by `<name>`.
        const id = declared ?? (name === 'layouts' ? fileId.replace(/\.layout$/i, '') : fileId)
        if (target.has(id)) throw new ResourceValidationError(`Duplicate ${name} id: ${id}`, file)
        target.set(id, parsed)
      }
    }
  }

  /**
   * Register a Pactor module package root.
   *
   * A packed module (`dist-module/manifest.json`, emitted by `pactor module
   * build`) is loaded through the Manifest V1 contract: pages namespaced as
   * `<manifest.id>:<pageId>`, paths prefixed with `basePath`, assets mapped to
   * `/modules/<id>/<version>/`. A plain resource package (e.g. `@comlino/ui-*`)
   * falls back to scanning `yaml/` and `module/yaml/`.
   */
  async registerModule(input: { id: string; root: string; expectedId?: string }): Promise<void> {
    if (this.modules.has(input.id)) throw new ResourceValidationError(`Duplicate module id: ${input.id}`)
    const root = safeRoot(input.root)
    await assertDirectory(root, 'Pactor module root')
    if (hasPackedModule(root)) {
      await this.registerPackedModule(root, input.expectedId !== undefined ? { expectedId: input.expectedId } : {})
      return
    }
    const pageFiles: string[] = []
    for (const directory of [join(root, 'yaml'), join(root, 'module', 'yaml')]) {
      if (!existsSync(directory)) continue
      const files: string[] = []
      await walkYaml(root, directory, files)
      for (const file of files.filter((entry) => /\.page\.ya?ml$/i.test(entry))) {
        const page = validatePage(parseYaml(await readFile(file, 'utf8')), file)
        if (this.pages.has(page.page.id)) throw new ResourceValidationError(`Duplicate page id: ${page.page.id}`, file)
        this.pages.set(page.page.id, page)
        pageFiles.push(page.page.id)
      }
    }
    const moduleSitemap = [
      join(root, 'sitemap.yaml'),
      join(root, 'yaml', 'sitemap.yaml'),
      join(root, 'module', 'yaml', 'sitemap.yaml')
    ].find((path) => existsSync(path))
    if (moduleSitemap) {
      // `menus: false` marks a module contribution. A plain resource package keeps
      // its own page ids (no namespace), so its menus keep theirs too; the app's
      // entries still win on a shared page.
      await this.loadSitemapFile(moduleSitemap, { menus: false })
    }
    this.modules.set(input.id, { id: input.id, pages: pageFiles })
  }

  /**
   * Load a packed module (Manifest V1). Pages keep their declaring id inside
   * the module but are addressed globally as `<moduleId>:<pageId>`, matching
   * the route table and `/api/pages/:id`.
   */
  async registerPackedModule(packageRoot: string, options: { expectedId?: string } = {}): Promise<PackedModule> {
    const packed = await readPackedModule(packageRoot)
    if (options.expectedId !== undefined && options.expectedId !== packed.id) {
      throw new ResourceValidationError(
        `Module id mismatch: declared "${options.expectedId}" but the packed manifest declares "${packed.id}"`,
        packageRoot
      )
    }
    if (this.modules.has(packed.id)) throw new ResourceValidationError(`Duplicate module id: ${packed.id}`)
    const pageFiles: string[] = []
    const files = await collectYamlFiles(packed.dslRoot)
    // `manifest.sitemap` is relative to the manifest directory (dist-module),
    // not to dslRoot: the descriptor is emitted as `dsl/sitemap.yaml`.
    const sitemapFile = resolve(packed.moduleRoot, packed.manifest.sitemap)
    for (const file of files.sort()) {
      if (file === sitemapFile) continue
      if (!/\.(?:page\.)?ya?ml$/i.test(file)) continue
      if (/\.layout\.ya?ml$/i.test(file) || /\.fragment\.ya?ml$/i.test(file)) continue
      if (/(^|[/\\])sitemap\.[^/\\]*ya?ml$/i.test(file)) continue
      const page = validatePage(parseYaml(await readFile(file, 'utf8')), file)
      const globalId = `${packed.id}:${page.page.id}`
      if (this.pages.has(globalId)) throw new ResourceValidationError(`Duplicate page id: ${globalId}`, file)
      this.pages.set(globalId, page)
      pageFiles.push(globalId)
    }
    // Module sitemap contributes page routes only; menus stay application-owned.
    // Pages absent from the module sitemap get a derived route so a module can
    // ship DSL without maintaining a route table.
    const routed = new Set<string>()
    if (existsSync(sitemapFile)) {
      const parsed = parseYaml(await readFile(sitemapFile, 'utf8')) as unknown
      const record = (parsed ?? {}) as { pages?: unknown; entries?: unknown; menus?: unknown }
      const entries = Array.isArray(record.pages) ? record.pages : Array.isArray(record.entries) ? record.entries : []
      for (const entry of entries as unknown[]) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new ResourceValidationError('Sitemap entry must be an object', sitemapFile)
        }
        const item = entry as Record<string, unknown>
        if (typeof item.id !== 'string' || typeof item.path !== 'string') {
          throw new ResourceValidationError('Sitemap entry requires a valid id and path', sitemapFile)
        }
        const id = `${packed.id}:${item.id}`
        const publicPath = joinModulePath(packed.basePath, normalizeSitemapPath(item.path, sitemapFile))
        if (this.sitemap.some((existing) => existing.id === id || existing.path === publicPath)) {
          throw new ResourceValidationError(`Duplicate sitemap entry: ${id} (${publicPath})`, sitemapFile)
        }
        const resource = typeof item.resource === 'string' ? item.resource : undefined
        if (resource !== undefined && !RESOURCE_CODE_PATTERN.test(resource)) {
          throw new ResourceValidationError(`Invalid sitemap resource code: ${resource}`, sitemapFile)
        }
        routed.add(id)
        this.sitemap.push({
          id,
          path: publicPath,
          title: typeof item.title === 'string' ? item.title : undefined,
          resource,
          moduleId: packed.id
        })
      }
      // A packed module's menus are namespaced like its pages, so `<moduleId>:<id>`
      // stays unique across modules and a `pageId` reference resolves globally.
      if (Array.isArray(record.menus)) {
        this.moduleMenus.push(
          ...this.parseMenus(record.menus as unknown[], sitemapFile, {
            moduleId: packed.id,
            basePath: packed.basePath
          })
        )
      } else if (record.menus !== undefined && record.menus !== null) {
        throw new ResourceValidationError('Sitemap menus must be an array', sitemapFile)
      }
    }
    for (const globalId of pageFiles) {
      if (routed.has(globalId)) continue
      const page = this.pages.get(globalId)!
      const localId = globalId.slice(packed.id.length + 1)
      const rawPath = typeof page.meta?.path === 'string' ? page.meta.path : `/${localId}`
      const publicPath = joinModulePath(packed.basePath, normalizeSitemapPath(rawPath, globalId))
      if (this.sitemap.some((existing) => existing.id === globalId || existing.path === publicPath)) {
        throw new ResourceValidationError(`Duplicate sitemap entry: ${globalId} (${publicPath})`, globalId)
      }
      this.sitemap.push({ id: globalId, path: publicPath, title: page.page.title, moduleId: packed.id })
    }
    this.packed.set(packed.id, packed)
    this.modules.set(packed.id, { id: packed.id, pages: pageFiles })
    return packed
  }

  /** Find a loaded page by id. */
  page(id: string): PactorPage | undefined {
    return this.pages.get(id)
  }

  /** List all loaded pages. */
  listPages(): PactorPage[] {
    return [...this.pages.values()]
  }

  /** Return a copy of loaded sitemap entries. */
  sitemapEntries(): SitemapEntry[] {
    return [...this.sitemap]
  }

  /**
   * The effective menu tree: application menus plus module contributions.
   *
   * A module that ships pages almost always wants them in the sidebar; requiring
   * the application to hand-maintain a copy of every module menu means every new
   * page needs an edit in each app's `sitemap.yaml`. Modules can therefore declare
   * their own menus, and the application still wins: if it declares an entry for
   * the same page, the app's entry replaces the module's, so a deployment can
   * reorder, rename, relocate or hide a module page without patching the module.
   */
  menuEntries(): MenuEntry[] {
    return cloneMenus(mergeMenus(this.menus, this.moduleMenus))
  }

  /** Loaded packed modules (Manifest V1), keyed by manifest id. */
  packedModules(): PackedModule[] {
    return [...this.packed.values()]
  }

  /** Find a layout by id. */
  layout(id: string): unknown {
    return this.layoutMap.get(id)
  }

  /** All declared layouts keyed by name. */
  layouts(): Record<string, unknown> {
    return Object.fromEntries(this.layoutMap)
  }

  /** Find a fragment by id. */
  fragment(id: string): unknown {
    return this.fragments.get(id)
  }

  /** List registered modules with page counts and versions. */
  listModules(): Array<{ id: string; version: string; pages: number }> {
    return [...this.modules.values()].map((module) => {
      const packed = this.packed.get(module.id)
      return { id: module.id, version: packed?.version ?? '0.0.0', pages: module.pages.length }
    })
  }

  /**
   * Modules that ship browser code, for the client bundle freshness gate.
   *
   * DSL-only modules have no `clientEntry`; they are served by the host but are
   * deliberately absent from `comlino-modules.json`. Comparing them would report
   * a permanently stale bundle.
   */
  clientModules(): Array<{ id: string; version: string }> {
    return [...this.packed.values()]
      .filter((module) => typeof module.manifest.clientEntry === 'string')
      .map((module) => ({ id: module.id, version: module.version }))
  }

  /** Resolve fragment references (`{type:'Fragment', props:{id}}`) in a page. */
  /** Replace Fragment/FragmentRef nodes for one page response. */
  resolveFragments(page: PactorPage): PactorPage {
    const resolveNode = (node: PactorNode, depth: number): PactorNode => {
      if (depth > 32) throw new ResourceValidationError('Fragment recursion limit reached', page.page.id)
      const props = node.props as { id?: string } | undefined
      if ((node.type === 'Fragment' || node.type === 'FragmentRef') && props?.id) {
        const fragment = this.fragments.get(props.id)
        if (!fragment) throw new ResourceValidationError(`Unknown fragment: ${props.id}`, page.page.id)
        if (fragment && typeof fragment === 'object' && 'body' in (fragment as Record<string, unknown>)) {
          const body = (fragment as { body: unknown }).body
          if (!body || typeof body !== 'object' || typeof (body as { type?: unknown }).type !== 'string') {
            throw new ResourceValidationError(`Fragment ${props.id} has no valid body node`, page.page.id)
          }
          validateNode(body as Record<string, unknown>, page.page.id, 0)
          return resolveNode(body as PactorNode, depth + 1)
        }
        if (!fragment || typeof fragment !== 'object' || typeof (fragment as { type?: unknown }).type !== 'string') {
          throw new ResourceValidationError(`Fragment ${props.id} is not a valid node`, page.page.id)
        }
        validateNode(fragment as Record<string, unknown>, page.page.id, 0)
        return resolveNode(fragment as PactorNode, depth + 1)
      }
      return {
        ...node,
        children: node.children?.map((child) => resolveNode(child, depth + 1))
      }
    }
    return { ...page, body: resolveNode(page.body, 0) }
  }
}

/**
 * Deep copy a menu tree so callers can filter or annotate entries without
 * mutating the loader's cached declaration.
 */
/**
 * Merge module menus under the application's, page-by-page.
 *
 * Rules, in order:
 * 1. an application entry always wins for its page, and module entries for that
 *    page are dropped (the app may also have moved it into a different group);
 * 2. otherwise a module entry is appended, namespaced, at the end of the tree;
 * 3. a module's own parent/child structure is preserved, since the module knew how
 *    its pages relate;
 * 4. app groups keep their `order`; module entries without one sort last.
 */
function mergeMenus(app: ReadonlyArray<MenuEntry>, modules: ReadonlyArray<MenuEntry>): MenuEntry[] {
  const appPages = new Set<string>()
  const collect = (entries: ReadonlyArray<MenuEntry>): void => {
    for (const entry of entries) {
      if (entry.pageId !== undefined) appPages.add(entry.pageId)
      if (entry.children) collect(entry.children)
    }
  }
  collect(app)
  const keepModuleEntry = (entry: MenuEntry): boolean => {
    if (entry.pageId !== undefined && appPages.has(entry.pageId)) return false
    return true
  }
  const prune = (entries: ReadonlyArray<MenuEntry>): MenuEntry[] => {
    const result: MenuEntry[] = []
    for (const entry of entries) {
      if (!keepModuleEntry(entry)) continue
      const children = entry.children ? prune(entry.children) : undefined
      // A group whose every child was taken over by the app has nothing left to
      // show and would render as an empty expander.
      if (entry.type === 'group' && (children === undefined || children.length === 0)) continue
      result.push(children === undefined ? entry : { ...entry, children })
    }
    return result
  }
  return [...cloneMenus([...app]), ...prune(modules)]
}

function cloneMenus(menus: MenuEntry[]): MenuEntry[] {
  return menus.map((menu) => ({
    ...menu,
    ...(menu.children ? { children: cloneMenus(menu.children) } : {})
  }))
}

/** Validate a resource root without retaining state; used by CLI check. */
export async function validateResourceRoot(root: string): Promise<{ valid: boolean; pages: number; errors: string[] }> {
  const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
  try {
    await loader.load(root)
    return { valid: true, pages: loader.listPages().length, errors: [] }
  } catch (error) {
    return { valid: false, pages: 0, errors: [(error as Error).message] }
  }
}
