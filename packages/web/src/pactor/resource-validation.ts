import { joinModulePath } from './module-pack.js'
import { ResourceValidationError, type MenuEntry, type PactorNode, type PactorPage } from './resource-types.js'

export const PAGE_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/
/**
 * Menu/page-id references may name a packed module page, whose global id is
 * `<moduleId>:<pageId>`. Each half is a plain id; a local id never has a colon.
 */
const SITEMAP_PAGE_REF_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}(:[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95})?$/
export const RESOURCE_CODE_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/

export function normalizeSitemapPath(value: string, path: string): string {
  if (!value.startsWith('/') || value.includes('?') || value.includes('#')) {
    throw new ResourceValidationError('Sitemap path must be an absolute path without query/hash', path)
  }
  if (value.split('/').includes('..')) {
    throw new ResourceValidationError('Sitemap path must not contain traversal', path)
  }
  return value.length > 1 ? value.replace(/\/+$/, '') : '/'
}

export function validatePage(value: unknown, path: string): PactorPage {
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

export function validateNode(node: Record<string, unknown>, path: string, depth: number): void {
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

/**
 * Validate and normalize a menu tree; ids must be unique within the tree.
 *
 * A module's menus are namespaced like its pages: the entry id becomes
 * `<moduleId>:<id>` and a `pageId` reference is rewritten to the global page id,
 * so two modules (or a module and the app) can declare the same local id without
 * colliding. `basePath` prefixes a declared `path`, matching how the module's
 * page routes are mounted.
 */
export function parseMenus(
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
