/**
 * Source-level extension package explanation.
 *
 * Reads the four files that make an extension installable and buildable —
 * `extension.yaml`, `package.json`, `pactor.module.json`, `resource-catalog.yaml` —
 * and reports both their effective configuration and cross-file consistency.
 * It is read-only and does not build, install or activate anything.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { validateExtensionDirectory, validateResourceDeclaration, type ExtensionManifest } from '@comlino/extensions'

export type ExplainSeverity = 'error' | 'warning'

export interface ExplainCheck {
  code: string
  severity: ExplainSeverity
  message: string
}

export interface PackageView {
  name?: string
  version?: string
  type?: string
  exports: Record<string, string>
  files: string[]
  scripts: Record<string, string>
}

export interface PactorModuleView {
  file: string
  id?: string
  name?: string
  basePath?: string
  yamlRoot?: string
  sitemap?: string
  clientEntry?: string
  target?: string
}

export interface ResourceCatalogView {
  file: string
  catalogId?: string
  version?: string
  domains: number
  resources: string[]
}

export interface ExtensionExplanation {
  path: string
  valid: boolean
  extension: {
    id: string
    version: string
    targets: string[]
    category?: string
    backend: boolean
    frontend: number
  }
  package: PackageView
  pactor?: PactorModuleView
  resourceCatalog?: ResourceCatalogView
  checks: ExplainCheck[]
}

const RESOURCE_CODE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/

async function readJson(file: string): Promise<Record<string, unknown> | undefined> {
  if (!existsSync(file)) return undefined
  try {
    const value = JSON.parse(await readFile(file, 'utf8')) as unknown
    return isRecord(value) ? value : undefined
  } catch {
    return undefined
  }
}

async function readYaml(file: string): Promise<Record<string, unknown> | undefined> {
  if (!existsSync(file)) return undefined
  try {
    const value = parseYaml(await readFile(file, 'utf8')) as unknown
    return isRecord(value) ? value : undefined
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {}
  const result: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') result[key] = entry
  }
  return result
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []
}

function packageView(value: Record<string, unknown> | undefined): PackageView {
  return {
    ...(asString(value?.['name']) !== undefined ? { name: asString(value?.['name']) } : {}),
    ...(asString(value?.['version']) !== undefined ? { version: asString(value?.['version']) } : {}),
    ...(asString(value?.['type']) !== undefined ? { type: asString(value?.['type']) } : {}),
    exports: stringMap(value?.['exports']),
    files: stringArray(value?.['files']),
    scripts: stringMap(value?.['scripts'])
  }
}

function add(checks: ExplainCheck[], severity: ExplainSeverity, code: string, message: string): void {
  checks.push({ code, severity, message })
}

async function readResourceCatalog(
  root: string,
  manifest: ExtensionManifest,
  checks: ExplainCheck[]
): Promise<ResourceCatalogView | undefined> {
  const file = join(root, 'resource-catalog.yaml')
  if (!existsSync(file)) return undefined
  const document = await readYaml(file)
  if (document === undefined) {
    add(checks, 'error', 'RESOURCE_CATALOG_INVALID', 'resource-catalog.yaml is not a valid YAML object')
    return { file, domains: 0, resources: [] }
  }
  const schema = validateResourceDeclaration(document)
  for (const issue of schema.issues) {
    add(checks, 'error', 'RESOURCE_CATALOG_SCHEMA', issue.message)
  }
  const metadata = isRecord(document['metadata']) ? document['metadata'] : {}
  const catalogId = asString(metadata['catalogId'])
  const version = asString(metadata['version'])
  const domains = Array.isArray(document['domains']) ? document['domains'] : []
  const resources: string[] = []
  for (const domain of domains) {
    if (!isRecord(domain)) continue
    const modules = Array.isArray(domain['modules']) ? domain['modules'] : []
    for (const module of modules) {
      if (!isRecord(module)) continue
      const entries = Array.isArray(module['resources']) ? module['resources'] : []
      for (const entry of entries) {
        if (!isRecord(entry)) continue
        const code = asString(entry['code'])
        if (code !== undefined) resources.push(code)
      }
    }
  }
  if (catalogId !== manifest.id) {
    add(
      checks,
      'error',
      'CATALOG_ID',
      `resource-catalog catalogId "${catalogId ?? ''}" must equal extension id "${manifest.id}"`
    )
  }
  if (version !== manifest.version) {
    add(
      checks,
      'error',
      'CATALOG_VERSION',
      `resource-catalog version "${version ?? ''}" must equal extension version "${manifest.version}"`
    )
  }
  for (const code of resources) {
    if (!RESOURCE_CODE.test(code)) add(checks, 'error', 'RESOURCE_CODE', `invalid resource code in catalog: ${code}`)
  }
  for (const code of new Set(resources.filter((entry, index) => resources.indexOf(entry) !== index))) {
    add(checks, 'error', 'RESOURCE_DUPLICATE', `duplicate resource code in catalog: ${code}`)
  }
  return {
    file,
    ...(catalogId !== undefined ? { catalogId } : {}),
    ...(version !== undefined ? { version } : {}),
    domains: domains.length,
    resources
  }
}

function checkPackageConsistency(
  manifest: ExtensionManifest,
  pkg: PackageView,
  checks: ExplainCheck[]
): void {
  if (pkg.type !== 'module') {
    add(checks, 'warning', 'PACKAGE_TYPE', 'package.json should declare "type": "module" for ESM extension output')
  }
  if (manifest.frontend === undefined) return
  if (!pkg.files.includes('dist-module')) {
    add(checks, 'warning', 'PACKAGE_FILES', 'package.json files should include "dist-module"')
  }
  if (!Object.values(pkg.scripts).some((script) => script.includes('pactor module build'))) {
    add(checks, 'warning', 'PACKAGE_SCRIPT', 'package.json should expose a build script that runs "pactor module build"')
  }
  for (const module of manifest.frontend.modules) {
    if (module.path !== undefined) {
      if (module.id !== manifest.id) {
        add(
          checks,
          'warning',
          'MODULE_ID',
          `path module id "${module.id}" should equal extension id "${manifest.id}"`
        )
      }
    } else if (module.id !== manifest.id) {
      add(
        checks,
        'error',
        'MODULE_ID',
        `frontend module id "${module.id}" must equal extension id "${manifest.id}"`
      )
    }
    if (module.package !== undefined && pkg.name !== undefined && module.package !== pkg.name) {
      add(
        checks,
        'error',
        'MODULE_PACKAGE',
        `frontend module package "${module.package}" must equal package.json name "${pkg.name}"`
      )
    }
    if (module.package !== undefined && pkg.exports['./manifest'] === undefined) {
      add(
        checks,
        'warning',
        'EXPORT_MANIFEST',
        'package.json should export "./manifest" -> "./dist-module/manifest.json"'
      )
    }
  }
}

async function checkPactorDescriptor(
  moduleRoot: string,
  moduleId: string,
  pkg: PackageView,
  checks: ExplainCheck[]
): Promise<PactorModuleView | undefined> {
  const file = join(moduleRoot, 'pactor.module.json')
  if (!existsSync(file)) {
    add(checks, 'error', 'PACTOR_DESCRIPTOR', `missing module descriptor: ${file}`)
    return undefined
  }
  const document = await readJson(file)
  if (document === undefined) {
    add(checks, 'error', 'PACTOR_INVALID', `invalid module descriptor: ${file}`)
    return undefined
  }
  const descriptor: PactorModuleView = {
    file,
    ...(asString(document['id']) !== undefined ? { id: asString(document['id']) } : {}),
    ...(asString(document['name']) !== undefined ? { name: asString(document['name']) } : {}),
    ...(asString(document['basePath']) !== undefined ? { basePath: asString(document['basePath']) } : {}),
    ...(asString(document['yamlRoot']) !== undefined ? { yamlRoot: asString(document['yamlRoot']) } : {}),
    ...(asString(document['sitemap']) !== undefined ? { sitemap: asString(document['sitemap']) } : {}),
    ...(asString(document['clientEntry']) !== undefined
      ? { clientEntry: asString(document['clientEntry']) }
      : {}),
    ...(asString(document['target']) !== undefined ? { target: asString(document['target']) } : {})
  }
  if (descriptor.id !== moduleId) {
    add(
      checks,
      'error',
      'PACTOR_ID',
      `pactor.module.json id "${descriptor.id ?? ''}" must equal frontend module id "${moduleId}"`
    )
  }
  if (descriptor.basePath === undefined || descriptor.basePath === '/' || descriptor.basePath === '') {
    add(
      checks,
      'error',
      'PACTOR_BASEPATH',
      'pactor.module.json basePath must be a non-root prefix such as "/demo"'
    )
  }
  if (descriptor.yamlRoot !== undefined && !existsSync(resolve(moduleRoot, descriptor.yamlRoot))) {
    add(
      checks,
      'error',
      'PACTOR_YAML_ROOT',
      `pactor.module.json yamlRoot does not exist: ${descriptor.yamlRoot}`
    )
  }
  if (descriptor.sitemap !== undefined && descriptor.yamlRoot !== undefined) {
    if (!existsSync(resolve(moduleRoot, descriptor.yamlRoot, descriptor.sitemap))) {
      add(
        checks,
        'error',
        'PACTOR_SITEMAP',
        `pactor.module.json sitemap does not exist: ${join(descriptor.yamlRoot, descriptor.sitemap)}`
      )
    }
  }
  if (descriptor.clientEntry !== undefined && !existsSync(resolve(moduleRoot, descriptor.clientEntry))) {
    add(
      checks,
      'error',
      'PACTOR_CLIENT_ENTRY',
      `pactor.module.json clientEntry does not exist: ${descriptor.clientEntry}`
    )
  }
  if (descriptor.clientEntry !== undefined && pkg.exports['./client'] === undefined) {
    add(checks, 'error', 'EXPORT_CLIENT', 'a clientEntry requires package.json exports["./client"]')
  }
  if (descriptor.clientEntry === undefined && pkg.exports['./client'] !== undefined) {
    add(
      checks,
      'warning',
      'EXPORT_CLIENT_STALE',
      'package.json exports["./client"] is declared but pactor.module.json has no clientEntry'
    )
  }
  return descriptor
}

/**
 * Explain one extension source directory.
 *
 * `valid` is false when manifest validation or a consistency check produced an
 * error. Warnings describe supported-but-risky combinations such as a legacy
 * path module whose id differs from the extension id.
 */
export async function explainExtension(input: string): Promise<ExtensionExplanation> {
  const root = resolve(input)
  const validation = await validateExtensionDirectory(root)
  const manifest = validation.manifest
  const checks: ExplainCheck[] = validation.issues.map((issue) => ({
    code: issue.code,
    severity: issue.severity === 'warning' ? 'warning' : 'error',
    message: issue.message
  }))
  const pkg = packageView(await readJson(join(root, 'package.json')))
  checkPackageConsistency(manifest, pkg, checks)

  const module = manifest.frontend?.modules[0]
  const moduleRoot = module?.path !== undefined ? resolve(root, module.path) : root
  const pactor =
    module !== undefined ? await checkPactorDescriptor(moduleRoot, module.id, pkg, checks) : undefined
  const resourceCatalog = await readResourceCatalog(root, manifest, checks)

  return {
    path: root,
    valid: checks.every((entry) => entry.severity !== 'error'),
    extension: {
      id: manifest.id,
      version: manifest.version,
      targets: [...manifest.targets],
      ...(manifest.category !== undefined ? { category: manifest.category } : {}),
      backend: manifest.backend !== undefined,
      frontend: manifest.frontend?.modules.length ?? 0
    },
    package: pkg,
    ...(pactor !== undefined ? { pactor } : {}),
    ...(resourceCatalog !== undefined ? { resourceCatalog } : {}),
    checks
  }
}
