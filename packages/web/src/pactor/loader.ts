/**
 * Pactor YAML resource loading and validation.
 *
 * Reads only server-side YAML from configured roots, validates DSL/page/node
 * structure with path/symlink/depth limits, registers native modules, and resolves
 * fragment references. Client JavaScript is never fetched remotely.
 */
import { readFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'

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
}

/** One sitemap entry; resource is optional and used for filtering. */
export interface SitemapEntry {
  id: string
  path: string
  title?: string
  /** If present, the entry is visible only when this resource is allowed. */
  resource?: string
}

/** Resources collected by a loader. */
export interface LoadedResources {
  /** Loaded pages by page id. */
  pages: Map<string, PactorPage>
  /** Filtered/native sitemap entries. */
  sitemap: SitemapEntry[]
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

function safeRoot(root: string): string {
  return resolve(root)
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
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(header.id)) {
    throw new ResourceValidationError('Invalid page id', path)
  }
  const body = page.body as Record<string, unknown> | undefined
  if (!body || typeof body !== 'object' || typeof body.type !== 'string') {
    throw new ResourceValidationError('Page requires a body node with type', path)
  }
  validateNode(body, path, 0)
  if (page.access) {
    const access = page.access as Record<string, unknown>
    if (access.type !== 'public' && access.type !== 'resource') {
      throw new ResourceValidationError('Invalid page access declaration', path)
    }
    if (access.type === 'resource' && (typeof access.resource !== 'string' || !access.resource.includes(':'))) {
      throw new ResourceValidationError('Page resource access requires a resource code', path)
    }
  }
  return {
    dsl: '1.0',
    page: { ...header, id: header.id },
    body: body as unknown as PactorNode,
    access: page.access as PactorPage['access'],
    meta: page.meta as Record<string, unknown> | undefined
  }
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
  let entries
  try {
    entries = await readdir(absolute, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    const full = join(absolute, entry.name)
    if (entry.isSymbolicLink()) throw new ResourceValidationError(`Symlink is not allowed in resources: ${full}`, full)
    if (entry.isDirectory()) await walkYaml(root, full, result)
    else if (entry.isFile() && /\.(ya?ml)$/i.test(entry.name)) result.push(full)
  }
}

/**
 * Pactor-native resource loader. Only server-side YAML is read here; client
 * JavaScript is built/imported separately and is never fetched remotely.
 */
export class PactorResourceLoader {
  private readonly pages = new Map<string, PactorPage>()
  private readonly layouts = new Map<string, unknown>()
  private readonly fragments = new Map<string, unknown>()
  private readonly sitemap: SitemapEntry[] = []
  private readonly modules = new Map<string, { id: string; root: string; pages: string[] }>()
  private readonly roots: string[] = []

  constructor(private readonly options: { allowPagesWithoutSitemap?: boolean } = {}) {}

  /** Load pages, sitemap, layouts and fragments from one server resource root. */
  async load(root: string): Promise<void> {
    const absoluteRoot = safeRoot(root)
    this.roots.push(absoluteRoot)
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
      const parsed = parseYaml(await readFile(sitemapFile, 'utf8')) as { pages?: unknown[]; entries?: unknown[] }
      const entries = (parsed.pages ?? parsed.entries ?? []) as Array<Record<string, unknown>>
      for (const entry of entries) {
        if (typeof entry.id !== 'string' || typeof entry.path !== 'string') {
          throw new ResourceValidationError('Sitemap entry requires id and path', sitemapFile)
        }
        this.sitemap.push({
          id: entry.id,
          path: entry.path,
          title: typeof entry.title === 'string' ? entry.title : undefined,
          resource: typeof entry.resource === 'string' ? entry.resource : undefined
        })
      }
    } else if (this.pages.size > 0) {
      for (const page of this.pages.values()) {
        this.sitemap.push({
          id: page.page.id,
          path: typeof page.meta?.path === 'string' ? page.meta.path : `/${page.page.id}`,
          title: page.page.title
        })
      }
    }
    if (!this.options.allowPagesWithoutSitemap && this.sitemap.length === 0) {
      throw new ResourceValidationError('No sitemap or pages found', absoluteRoot)
    }
    await this.loadAuxiliary(absoluteRoot, 'layouts', this.layouts)
    await this.loadAuxiliary(absoluteRoot, 'fragments', this.fragments)
  }

  private async loadAuxiliary(root: string, name: 'layouts' | 'fragments', target: Map<string, unknown>): Promise<void> {
    const directories = [join(root, name), join(root, 'yaml', name), join(root, 'src', 'server', 'yaml', name)].filter((dir) =>
      existsSync(dir)
    )
    for (const directory of directories) {
      const files: string[] = []
      await walkYaml(root, directory, files)
      for (const file of files) {
        const parsed = parseYaml(await readFile(file, 'utf8')) as unknown
        const record = parsed as { id?: string }
        const id = record?.id ?? relative(directory, file).replace(/\.ya?ml$/i, '')
        if (target.has(id)) throw new ResourceValidationError(`Duplicate ${name} id: ${id}`, file)
        target.set(id, parsed)
      }
    }
  }

  /** Register a native Pactor module directory; resources are role-scoped by the app. */
  /** Register a Pactor module root and collect its `.page.yaml` files. */
  async registerModule(input: { id: string; root: string }): Promise<void> {
    if (this.modules.has(input.id)) throw new ResourceValidationError(`Duplicate module id: ${input.id}`)
    const root = safeRoot(input.root)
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
    this.modules.set(input.id, { id: input.id, root, pages: pageFiles })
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

  /** Find a layout by id. */
  layout(id: string): unknown {
    return this.layouts.get(id)
  }

  /** Find a fragment by id. */
  fragment(id: string): unknown {
    return this.fragments.get(id)
  }

  /** List registered modules and page counts. */
  listModules(): Array<{ id: string; pages: number }> {
    return [...this.modules.values()].map((module) => ({ id: module.id, pages: module.pages.length }))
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
          return resolveNode((fragment as { body: PactorNode }).body, depth + 1)
        }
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
