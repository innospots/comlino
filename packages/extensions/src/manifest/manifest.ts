/**
 * Extension manifest loading and validation.
 *
 * JSON Schema checks shape; semantic checks cover SemVer, targets, safe relative
 * paths, module references, dependency ids, lifecycle constraints, package metadata
 * and configuration defaults. Validation is side-effect free.
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { parse as parseYaml } from 'yaml'
import semver from 'semver'
import type { Realm } from '@comlino/base'
import { extensionSchema } from './extension.schema.js'

/** Current extension manifest schema version. */
export const SCHEMA_VERSION = '1.0'

/** Application target a package can be installed into. */
export type ExtensionTarget = Realm
/** Database dialects an extension can support. */
export type DatabaseDialect = 'sqlite' | 'mysql' | 'postgresql'
/** Delivery category; classification only, not an authorization boundary. */
export type ExtensionCategory = 'foundation' | 'integration' | 'domain' | 'ui' | 'fullstack' | 'application'

/** Pactor module reference by npm package or relative path. */
export interface FrontendModuleRef {
  id: string
  package?: string
  path?: string
  targets: ExtensionTarget[]
}

/** Validated extension.yaml contract. */
export interface ExtensionManifest {
  /** Manifest format version; currently 1.0. */
  schemaVersion: '1.0'
  /** Stable reverse-domain id, e.g. example.customer. */
  id: string
  /** Human-readable package name. */
  name: string
  /** Strict SemVer package version. */
  version: string
  description?: string
  /** Publisher/owner identity, not a signature trust root. */
  publisher: string
  license?: string
  category?: ExtensionCategory
  /** Deployment targets where this package may be enabled. */
  targets: ExtensionTarget[]
  compatibility: {
    comlino: string
    cordis?: string
    pactor?: string
    databases: DatabaseDialect[]
  }
  /** Required and optional extension dependency ranges. */
  dependencies?: {
    extensions?: Record<string, string>
    optionalExtensions?: Record<string, string>
  }
  /** Compiled backend entry points, selected by target/shared. */
  backend?: {
    contributions: string
    components: Partial<Record<'shared' | 'admin' | 'portal' | 'standalone', string>>
  }
  /** Pactor-native frontend modules; package/path is mutually exclusive. */
  frontend?: { modules: FrontendModuleRef[] }
  /** SQL migration namespace and directory. */
  persistence?: { namespace: string; migrations: string }
  /** Configuration schema and defaults, validated before install. */
  configuration?: { schema: string; defaults: string }
  /** v1 activation is restart-based and uninstall preserves business data. */
  lifecycle: { activation: 'restart'; preserveData: true }
}

/** One validation finding with stable code and severity. */
export interface ExtensionValidationIssue {
  code: string
  message: string
  path?: string
  severity: 'error' | 'warning'
}

/** Manifest load/schema failure carrying all validation issues. */
export class ManifestError extends Error {
  constructor(
    message: string,
    readonly issues: ReadonlyArray<ExtensionValidationIssue>
  ) {
    super(message)
    this.name = 'ManifestError'
  }
}

const ajv: any = new (Ajv2020 as unknown as new (options: unknown) => unknown)({ allErrors: true, strict: false })
const validateSchemaShape = ajv.compile(extensionSchema) as ((value: unknown) => boolean) & {
  errors?: Array<{ instancePath?: string; message?: string; params?: Record<string, unknown> }>
}

const EXTENSION_ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

function isValidRange(range: string): boolean {
  // Delegate range syntax to semver; the previous hand-written regex rejected
  // valid expressions such as `^1.0.0 || ^2.0.0` and hyphen ranges.
  return semver.validRange(range, { includePrerelease: true }) !== null
}

/** Accept only normalized ./-relative paths that cannot escape the package root. */
export function isSafeRelativePath(path: string): boolean {
  if (!path.startsWith('./')) return false
  if (path.includes('\\') || path.includes('\0')) return false
  if (path.startsWith('//') || isAbsolute(path)) return false
  const normalized = path.replaceAll('\\', '/')
  if (normalized.split('/').some((segment) => segment === '..')) return false
  return true
}

function issue(
  issues: ExtensionValidationIssue[],
  code: string,
  message: string,
  path?: string,
  severity: 'error' | 'warning' = 'error'
): void {
  issues.push({ code, message, path, severity })
}

/** Validate a parsed manifest object and its file references. */
export function validateManifestObject(
  value: unknown,
  options: { root?: string; checkFiles?: boolean } = {}
): { manifest: ExtensionManifest; issues: ExtensionValidationIssue[] } {
  const issues: ExtensionValidationIssue[] = []
  if (!value || typeof value !== 'object') {
    throw new ManifestError('Manifest must be an object', [{ code: 'MANIFEST_TYPE', message: 'Manifest must be an object', severity: 'error' }])
  }
  if (!validateSchemaShape(value)) {
    for (const error of validateSchemaShape.errors ?? []) {
      issue(issues, 'SCHEMA', `${error.instancePath || '$'} ${error.message ?? 'is invalid'}`, error.instancePath)
    }
    throw new ManifestError('Extension manifest does not match the JSON Schema', issues)
  }
  const manifest = value as ExtensionManifest
  if (!semver.valid(manifest.version)) issue(issues, 'VERSION', `Invalid SemVer version: ${manifest.version}`, 'version')
  if (!manifest.targets.every((target) => ['admin', 'portal', 'standalone'].includes(target))) {
    issue(issues, 'TARGET', 'Invalid target', 'targets')
  }
  for (const [key, range] of Object.entries(manifest.compatibility)) {
    if (key === 'databases') continue
    if (typeof range === 'string' && !isValidRange(range)) {
      issue(issues, 'COMPATIBILITY', `Invalid SemVer range for ${key}: ${range}`, `compatibility.${key}`)
    }
  }
  for (const [name, range] of Object.entries({
    ...(manifest.dependencies?.extensions ?? {}),
    ...(manifest.dependencies?.optionalExtensions ?? {})
  })) {
    if (!EXTENSION_ID.test(name)) issue(issues, 'DEPENDENCY_ID', `Invalid dependency id: ${name}`, 'dependencies')
    if (!isValidRange(range)) issue(issues, 'DEPENDENCY_RANGE', `Invalid dependency range for ${name}: ${range}`, 'dependencies')
    if (name === manifest.id) issue(issues, 'DEPENDENCY_SELF', 'Extension cannot depend on itself', 'dependencies')
  }
  if (manifest.backend) {
    for (const [key, entry] of Object.entries(manifest.backend.components)) {
      if (!isSafeRelativePath(entry)) issue(issues, 'PATH', `Unsafe component path for ${key}: ${entry}`, `backend.components.${key}`)
      if ((key === 'admin' || key === 'portal' || key === 'standalone') && !manifest.targets.includes(key)) {
        issue(issues, 'TARGET_COMPONENT', `Component ${key} provided but target not declared`, `backend.components.${key}`)
      }
    }
    if (!isSafeRelativePath(manifest.backend.contributions)) {
      issue(issues, 'PATH', 'Unsafe contributions path', 'backend.contributions')
    }
  }
  if (manifest.frontend) {
    const ids = new Set<string>()
    for (const module of manifest.frontend.modules) {
      if (ids.has(module.id)) issue(issues, 'MODULE_ID', `Duplicate frontend module id: ${module.id}`, 'frontend.modules')
      ids.add(module.id)
      if (module.path && !isSafeRelativePath(module.path)) issue(issues, 'PATH', `Unsafe module path: ${module.path}`, 'frontend.modules')
      if (module.package && module.path) issue(issues, 'MODULE_SOURCE', 'Module must use package or path, not both', 'frontend.modules')
      if (module.package && /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(module.package)) {
        issue(issues, 'REMOTE_JS', 'Remote JavaScript modules are not allowed', 'frontend.modules')
      }
      if (module.package && /^(?:file|data|ftp|https?):/i.test(module.package)) {
        issue(issues, 'REMOTE_JS', 'Remote or file JavaScript modules are not allowed', 'frontend.modules')
      }
      if (!manifest.targets.some((target) => module.targets.includes(target))) {
        issue(issues, 'TARGET_MODULE', 'Module targets are outside the extension targets', 'frontend.modules')
      }
    }
  }
  if (manifest.persistence) {
    if (!isSafeRelativePath(manifest.persistence.migrations)) {
      issue(issues, 'PATH', 'Unsafe migrations directory', 'persistence.migrations')
    }
  }
  if (manifest.configuration) {
    if (!isSafeRelativePath(manifest.configuration.schema)) issue(issues, 'PATH', 'Unsafe config schema path', 'configuration.schema')
    if (!isSafeRelativePath(manifest.configuration.defaults)) issue(issues, 'PATH', 'Unsafe config defaults path', 'configuration.defaults')
  }
  if (manifest.lifecycle.activation !== 'restart') issue(issues, 'LIFECYCLE', 'Only restart activation is supported', 'lifecycle.activation')
  if (manifest.lifecycle.preserveData !== true) issue(issues, 'LIFECYCLE', 'preserveData must be true', 'lifecycle.preserveData')

  if (options.checkFiles && options.root) {
    const root = resolve(options.root)
    const requireFile = (path: string, label: string) => {
      const absolute = resolve(root, path)
      const rel = relative(root, absolute)
      if (rel.startsWith('..') || isAbsolute(rel)) {
        issue(issues, 'PATH_ESCAPE', `Path escapes the extension root: ${path}`, label)
      } else if (!existsSync(absolute)) {
        issue(issues, 'MISSING_FILE', `Missing ${label}: ${path}`, label)
      }
    }
    if (manifest.backend) {
      requireFile(manifest.backend.contributions, 'backend.contributions')
      for (const [key, entry] of Object.entries(manifest.backend.components)) requireFile(entry, `backend.components.${key}`)
    }
    if (manifest.persistence) requireFile(manifest.persistence.migrations, 'persistence.migrations')
    if (manifest.configuration) {
      requireFile(manifest.configuration.schema, 'configuration.schema')
      requireFile(manifest.configuration.defaults, 'configuration.defaults')
    }
    for (const module of manifest.frontend?.modules ?? []) {
      if (module.path) requireFile(module.path, 'frontend.modules.path')
    }
  }
  return { manifest, issues }
}

/** Load and validate `extension.yaml`/`extension.yml` from a directory. */
export async function loadManifest(root: string): Promise<{
  manifest: ExtensionManifest
  issues: ExtensionValidationIssue[]
}> {
  const candidates = ['extension.yaml', 'extension.yml', 'extension.json']
  const file = candidates.map((name) => resolve(root, name)).find((path) => existsSync(path))
  if (!file) throw new ManifestError(`No extension manifest found in ${root}`, [{ code: 'MISSING_MANIFEST', message: 'extension.yaml is required', severity: 'error' }])
  const text = await readFile(file, 'utf8')
  let parsed: unknown
  try {
    parsed = file.endsWith('.json') ? JSON.parse(text) : parseYaml(text)
  } catch (error) {
    throw new ManifestError(`Invalid manifest syntax: ${(error as Error).message}`, [{ code: 'SYNTAX', message: (error as Error).message, severity: 'error' }])
  }
  return validateManifestObject(parsed, { root, checkFiles: true })
}

/** Ensure package.json and manifest agree on version. */
export async function validatePackageMetadata(root: string, manifest: ExtensionManifest): Promise<ExtensionValidationIssue[]> {
  const issues: ExtensionValidationIssue[] = []
  const path = resolve(root, 'package.json')
  if (!existsSync(path)) return [{ code: 'PACKAGE_JSON', message: 'package.json is required', severity: 'error' }]
  let pkg: { version?: string; name?: string }
  try {
    pkg = JSON.parse(await readFile(path, 'utf8')) as { version?: string; name?: string }
  } catch (error) {
    return [{ code: 'PACKAGE_JSON', message: `Invalid package.json: ${(error as Error).message}`, severity: 'error' }]
  }
  if (pkg.version !== manifest.version) {
    issues.push({
      code: 'VERSION_MISMATCH',
      message: `package.json version ${pkg.version} does not match manifest ${manifest.version}`,
      severity: 'error'
    })
  }
  return issues
}

/** Validate a directory completely, returning all errors/warnings. */
export async function validateExtensionDirectory(root: string): Promise<{
  manifest: ExtensionManifest
  issues: ExtensionValidationIssue[]
  valid: boolean
}> {
  let loaded
  try {
    loaded = await loadManifest(root)
  } catch (error) {
    if (error instanceof ManifestError) {
      return {
        manifest: { id: 'invalid', version: '0.0.0' } as ExtensionManifest,
        issues: [...error.issues],
        valid: false
      }
    }
    throw error
  }
  const { manifest, issues } = loaded
  issues.push(...(await validatePackageMetadata(root, manifest)))
  if (manifest.configuration) {
    try {
      const schema = JSON.parse(await readFile(resolve(root, manifest.configuration.schema), 'utf8'))
      const defaults = parseYaml(await readFile(resolve(root, manifest.configuration.defaults), 'utf8'))
      const validate = ajv.compile(schema)
      if (!validate(defaults)) {
        for (const error of validate.errors ?? []) {
          issues.push({
            code: 'DEFAULTS_SCHEMA',
            message: `${error.instancePath || '$'} ${error.message ?? 'is invalid'}`,
            severity: 'error'
          })
        }
      }
    } catch (error) {
      issues.push({ code: 'CONFIG', message: (error as Error).message, severity: 'error' })
    }
  }
  return { manifest, issues, valid: issues.every((entry) => entry.severity !== 'error') }
}

/** Assert a strict SemVer version (no range operators). */
export function assertValidVersion(version: string): void {
  if (!SEMVER.test(version)) throw new Error(`Invalid SemVer: ${version}`)
}

export { semver }
