import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { resolveInstalledPackage } from '@comlino/core/installed'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import type { PactorResourceLoader } from './loader.js'

/** Register contributed and configured modules in precedence order. */
export async function loadPactorModules(
  loader: PactorResourceLoader,
  appRoot: string,
  root: string,
  contributions: ContributionSnapshot['modules'],
  configured: readonly string[]
): Promise<void> {
  const requireFromApp = createRequire(join(appRoot, 'package.json'))
  // `require.resolve('<pkg>/package.json')` fails for packages that declare
  // an `exports` map without exposing `./package.json` — every packed Pactor
  // module looks like that. Fall back to a node_modules walk.
  const resolvePackage = (name: string): string | undefined =>
    resolveInstalledPackage(name, { appRoot: appRoot, requireFromApp })
  // Module sources, in declaration order: extension contributions first
  // (an artifact decides what it ships), then the application config.
  // A missing optional package is left to the build report; a present but
  // invalid one fails startup rather than silently disappearing.
  // Deduplicate on the resolved directory so a package declared by both an
  // extension and the config is loaded once.
  const registered = new Set<string>()
  const register = async (id: string, moduleRoot: string | undefined, expectedId?: string): Promise<void> => {
    if (!moduleRoot || !existsSync(moduleRoot)) return
    const key = resolve(moduleRoot)
    if (registered.has(key)) return
    await loader.registerModule({ id, root: key, ...(expectedId !== undefined ? { expectedId } : {}) })
    registered.add(key)
  }
  for (const contributed of contributions) {
    const moduleRoot =
      contributed.resolvedPath ??
      (contributed.path !== undefined ? resolve(root, contributed.path) : undefined) ??
      (contributed.package !== undefined ? resolvePackage(contributed.package) : undefined)
    // A `path` reference declares the module id directly, so a packed
    // manifest must agree with it. A `package` reference names an npm
    // package, whose manifest id legitimately differs from the package name.
    await register(contributed.id, moduleRoot, contributed.path !== undefined ? contributed.id : undefined)
  }
  for (const moduleId of configured) {
    await register(moduleId, resolvePackage(moduleId))
  }
}
