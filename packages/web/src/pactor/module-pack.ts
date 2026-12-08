/**
 * Pactor Module Pack (Manifest V1) reading.
 *
 * A packed module is a normal npm package whose root contains `dist-module/`:
 *
 * ```text
 * dist-module/
 *   manifest.json        # Manifest V1 descriptor
 *   dsl/sitemap.yaml     # module pages (+ layouts, ignored by Comlino)
 *   dsl/<pageId>.yaml
 *   client/index.js      # ESM, named export `extensions`
 *   client/index.css
 *   assets/**            # public copy, served under /modules/<id>/<version>/
 *   server/index.mjs     # optional
 * ```
 *
 * Only paths inside the package are accepted; `..`, absolute paths, and
 * symlinked roots are rejected, matching the resource loader's rules.
 */
import { existsSync } from 'node:fs'
import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'

/** Resolved Manifest V1 descriptor emitted by `pactor module build`. */
export interface ModuleManifestV1 {
  schemaVersion: '1'
  id: string
  name: string
  version: string
  pactorVersionRange?: string
  basePath: string
  sitemap: string
  dslRoot: string
  assetsRoot: string
  clientEntry?: string
  styles?: string[]
  serverEntry?: string
  apiPrefixes?: string[]
  dependencies?: string[]
}

/** A packed module resolved from an installed package root. */
export interface PackedModule {
  /** Manifest id; used as the page id namespace and asset path segment. */
  id: string
  version: string
  /** URL prefix for module pages, normalized to have no trailing slash. */
  basePath: string
  manifest: ModuleManifestV1
  /** Package root (the directory containing package.json and dist-module/). */
  packageRoot: string
  /** Absolute path to the manifest directory (dist-module). */
  moduleRoot: string
  /** Absolute path to the page DSL directory. */
  dslRoot: string
  /** Absolute path to the static assets directory. */
  assetsRoot: string
  /** Public URL prefix for module assets, e.g. `/modules/<id>/<version>`. */
  assetPath: string
}

/** Invalid or unsafe module pack. */
export class ModulePackError extends Error {
  constructor(message: string, readonly path?: string) {
    super(message)
    this.name = 'ModulePackError'
  }
}

const MODULE_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/i

/** Directory name holding the packed output inside an npm package. */
export const PACKED_MODULE_DIR = 'dist-module'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reject a manifest-declared path that escapes the package or is absolute.
 * Returns the absolute path when safe.
 */
function insidePackage(packageRoot: string, declared: string, label: string): string {
  if (isAbsolute(declared)) {
    throw new ModulePackError(`${label} must be a package-relative path`, declared)
  }
  if (declared.split(/[\\/]/).includes('..')) {
    throw new ModulePackError(`${label} must not contain traversal`, declared)
  }
  const absolute = resolve(packageRoot, declared)
  const rel = relative(packageRoot, absolute)
  if (rel.startsWith('..') || rel === '') {
    throw new ModulePackError(`${label} escapes the package root`, declared)
  }
  return absolute
}

function requireString(record: Record<string, unknown>, key: string, file: string): string {
  const value = record[key]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ModulePackError(`Manifest requires a non-empty ${key}`, file)
  }
  return value
}

/** Normalize a basePath: leading slash, no trailing slash, never `/`. */
export function normalizeBasePath(value: string, id: string): string {
  let path = value.trim()
  if (!path.startsWith('/')) path = `/${path}`
  path = path.replace(/\/+$/, '')
  if (path === '') {
    throw new ModulePackError(`Module ${id} must declare a non-root basePath; use a unique prefix such as /${id}`)
  }
  return path
}

/** Join a module base path with a page path without producing `//`. */
export function joinModulePath(basePath: string, pagePath: string): string {
  const base = basePath.replace(/\/+$/, '')
  const page = pagePath.startsWith('/') ? pagePath : `/${pagePath}`
  if (page === '/') return base
  return `${base}${page.replace(/\/+$/, '')}`
}

/** Does this package root contain a packed module (`dist-module/manifest.json`)? */
export function hasPackedModule(packageRoot: string): boolean {
  return existsSync(join(packageRoot, PACKED_MODULE_DIR, 'manifest.json'))
}

/**
 * Parse `<packageRoot>/dist-module/manifest.json` into a validated descriptor.
 * Throws `ModulePackError` on shape, id, or path violations.
 */
export async function readPackedModule(packageRoot: string): Promise<PackedModule> {
  const root = resolve(packageRoot)
  let info
  try {
    info = await lstat(root)
  } catch {
    throw new ModulePackError(`Module package root does not exist: ${root}`, root)
  }
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new ModulePackError(`Module package root must be a real directory: ${root}`, root)
  }

  const moduleRoot = join(root, PACKED_MODULE_DIR)
  const file = join(moduleRoot, 'manifest.json')
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new ModulePackError(`Missing module manifest: ${file}`, file)
    }
    throw new ModulePackError(`Invalid module manifest JSON: ${file}: ${(error as Error).message}`, file)
  }
  if (!isRecord(parsed)) throw new ModulePackError('Module manifest must be a JSON object', file)
  if (parsed['schemaVersion'] !== '1') {
    throw new ModulePackError(
      `Unsupported module manifest schemaVersion: ${String(parsed['schemaVersion'])} (expected "1")`,
      file
    )
  }

  const id = requireString(parsed, 'id', file)
  if (!MODULE_ID_PATTERN.test(id)) throw new ModulePackError(`Invalid module id: ${id}`, file)
  const version = requireString(parsed, 'version', file)

  const dslRoot = insidePackage(moduleRoot, requireString(parsed, 'dslRoot', file), 'dslRoot')
  const assetsRoot = insidePackage(moduleRoot, requireString(parsed, 'assetsRoot', file), 'assetsRoot')
  for (const [label, declared] of [
    ['sitemap', requireString(parsed, 'sitemap', file)],
    ...(typeof parsed['clientEntry'] === 'string' ? ([['clientEntry', parsed['clientEntry']]] as const) : []),
    ...(Array.isArray(parsed['styles'])
      ? (parsed['styles'] as unknown[]).map((entry, index) => [`styles[${index}]`, String(entry)] as const)
      : []),
    ...(typeof parsed['serverEntry'] === 'string' ? ([['serverEntry', parsed['serverEntry']]] as const) : [])
  ]) {
    insidePackage(moduleRoot, declared, label)
  }

  const manifest = parsed as unknown as ModuleManifestV1
  const basePath = normalizeBasePath(typeof manifest.basePath === 'string' ? manifest.basePath : `/${id}`, id)

  if (!existsSync(dslRoot)) {
    throw new ModulePackError(`Module DSL directory does not exist: ${dslRoot}`, dslRoot)
  }
  const realRoot = await realpath(root)
  const realDsl = await realpath(dslRoot)
  if (!realDsl.startsWith(`${realRoot}/`) && realDsl !== realRoot) {
    throw new ModulePackError(`Module DSL directory escapes the package via symlink: ${dslRoot}`, dslRoot)
  }

  return {
    id,
    version,
    basePath,
    manifest,
    packageRoot: root,
    moduleRoot,
    dslRoot,
    assetsRoot,
    assetPath: `/modules/${id}/${version}`
  }
}
