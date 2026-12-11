import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { parse as parseYaml } from 'yaml'
import { resolveInstalledPackage } from '@comlino/core/installed'
import type { ResourceCatalogDeclaration } from '@comlino/core/runtime'
import { resourceDeclarationSchema } from '../manifest/resource-declaration.schema.js'

const ajv: any = new (Ajv2020 as unknown as new (options: unknown) => unknown)({ allErrors: true, strict: false })
const validate = ajv.compile(resourceDeclarationSchema) as ((value: unknown) => boolean) & {
  errors?: Array<{ instancePath?: string; message?: string }> | null
}

/** Read and validate one resource catalog declaration file. */
export async function loadResourceCatalogFile(path: string): Promise<ResourceCatalogDeclaration> {
  const value = parseYaml(await readFile(path, 'utf8')) as unknown
  if (!validate(value)) {
    const details = (validate.errors ?? [])
      .map((error) => `${error.instancePath ?? '/'} ${error.message ?? 'invalid'}`)
      .join('; ')
    throw new Error(`Invalid resource catalog ${path}: ${details}`)
  }
  return value as ResourceCatalogDeclaration
}

/** Candidate locations inside an installed package. */
function catalogPaths(root: string): string[] {
  return [
    join(root, 'resource-catalog.yaml'),
    join(root, 'resources', 'resource-catalog.yaml'),
    join(root, 'META-INF', 'innos-resources', 'resource-catalog.yaml')
  ]
}

/** Resolve a package's catalog file, if it ships one. */
export function resolvePackageResourceCatalog(packageRoot: string): string | undefined {
  return catalogPaths(packageRoot).find((path) => existsSync(path))
}

/**
 * Load resource catalog declarations from an application's installed dependency
 * packages. Extension packages are skipped here because their catalog files are
 * loaded by the deployment loader with the extension artifact.
 */
export async function loadPackageResourceCatalogs(options: {
  root: string
  /** Extra package names to inspect; app runtime dependencies are included. */
  packages?: ReadonlyArray<string>
  includeDependencies?: boolean
}): Promise<{ catalogs: ResourceCatalogDeclaration[]; warnings: string[] }> {
  const packageFile = join(options.root, 'package.json')
  const appPackage = existsSync(packageFile)
    ? JSON.parse(await readFile(packageFile, 'utf8')) as {
        dependencies?: Record<string, string>
        peerDependencies?: Record<string, string>
      }
    : {}
  const names = new Set(options.packages ?? [])
  if (options.includeDependencies !== false) {
    for (const name of Object.keys(appPackage.dependencies ?? {})) names.add(name)
    for (const name of Object.keys(appPackage.peerDependencies ?? {})) names.add(name)
  }

  const catalogs: ResourceCatalogDeclaration[] = []
  const warnings: string[] = []
  for (const name of names) {
    const packageRoot = resolveInstalledPackage(name, { appRoot: options.root })
    if (packageRoot === undefined) {
      warnings.push(`resource catalog package is not installed: ${name}`)
      continue
    }
    // Extension packages own their catalog through extension install/plan/apply.
    if (existsSync(join(packageRoot, 'extension.yaml')) || existsSync(join(packageRoot, 'extension.yml'))) {
      continue
    }
    const file = resolvePackageResourceCatalog(packageRoot)
    if (file === undefined) continue
    catalogs.push(await loadResourceCatalogFile(file))
  }
  return { catalogs, warnings }
}
