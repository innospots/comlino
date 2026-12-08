/**
 * Frontend module discovery for one application.
 *
 * The bundled module set is the union of:
 *
 * 1. `config.web.modules` — packages the application declares explicitly;
 * 2. **enabled** extension artifacts whose `frontend.modules` target this realm;
 * 3. `options.overrides` — caller-supplied entries (tests, tooling).
 *
 * Discovery runs at build time and never fetches anything remotely: a module is
 * imported statically from an installed directory. Enabled state is read from
 * `config/extensions.yaml`, matching what the server would actually activate, so
 * a disabled extension contributes neither pages nor client code.
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { resolveInstalledPackage } from '@comlino/core/installed'
import { ArtifactStore, loadDesiredState } from '@comlino/extensions'

/** One frontend module resolved for bundling. */
export interface ResolvedFrontendModule {
  /** Manifest id; used for page-id namespacing and asset paths. */
  id: string
  version: string
  /** Package name as declared (npm specifier or package name). */
  packageName: string
  /** Absolute directory holding the module (`dist-module/`'s parent or the module root). */
  moduleRoot: string
  /** Import specifier for the client entry. */
  clientSpecifier: string
  /** Import specifier for the module styles, when declared. */
  styleSpecifier?: string
  /**
   * Artifact digest when the module comes from an installed extension.
   *
   * The fingerprint compares digests, not just versions: repacking at the same
   * version still changes the bytes that run.
   */
  digest?: string
  /** Why this module was included; useful in build reports. */
  source: 'config' | 'extension' | 'override'
}

/** Packed module manifest subset needed for bundling. */
interface BundlingManifest {
  id?: unknown
  version?: unknown
  styles?: unknown
  clientEntry?: unknown
}

/** Raised when module discovery cannot produce a valid set. */
export class ModuleDiscoveryError extends Error {
  constructor(message: string, readonly detail?: string) {
    super(message)
    this.name = 'ModuleDiscoveryError'
  }
}

/** Options for {@link discoverFrontendModules}. */
export interface DiscoverOptions {
  /** Application root containing `package.json` (and optionally `extensions/`). */
  root: string
  /** Realm whose `frontend.modules[].targets` must match. */
  target: 'admin' | 'portal' | 'standalone'
  /** `config.web.modules` values. */
  modules?: readonly string[]
  /** Explicit extra modules; bypasses config/extension discovery. */
  overrides?: ReadonlyArray<{ package: string }>
  /** Skip extension artifact scanning (tests, isolated builds). */
  skipExtensions?: boolean
  /**
   * Workspace root holding `config/extensions.yaml` and `extensions/`.
   *
   * An npm workspace keeps extension state at its root while the frontend lives
   * in `apps/web`, so a build that only looked under `root` would find nothing and
   * silently bundle no modules. Defaults to searching upward from `root`.
   */
  workspaceRoot?: string
  /** Explicit desired-state file; overrides `workspaceRoot` discovery. */
  extensionsFile?: string
  /** Explicit artifact store directory; overrides `workspaceRoot` discovery. */
  storeRoot?: string
  /** Emit non-fatal findings (e.g. a declared but missing package). */
  onWarning?: (message: string) => void
}

/**
 * Locate the workspace root by walking upward for `config/extensions.yaml`.
 *
 * Stops at the filesystem root. Returns `undefined` when no extension state
 * exists anywhere above `root`, which is the normal case for a standalone frontend
 * project that only uses npm packages.
 */
export function findWorkspaceRoot(start: string): string | undefined {
  let current = resolve(start)
  for (;;) {
    if (existsSync(join(current, 'config', 'extensions.yaml'))) return current
    const parent = dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

function readManifest(moduleRoot: string): BundlingManifest | undefined {
  const file = join(moduleRoot, 'dist-module', 'manifest.json')
  if (!existsSync(file)) return undefined
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as BundlingManifest
  } catch (error) {
    throw new ModuleDiscoveryError(`Invalid module manifest: ${file}`, (error as Error).message)
  }
}

/** Read a package's `exports` map; `undefined` when unreadable. */
function readExports(packageRoot: string): Record<string, unknown> | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')) as {
      exports?: Record<string, unknown>
    }
    return pkg.exports
  } catch {
    return undefined
  }
}

/** A module that declares a client export but has not been built yet. */
export class ModuleNotBuiltError extends Error {
  constructor(
    message: string,
    readonly packageName: string,
    readonly expectedPath: string
  ) {
    super(message)
    this.name = 'ModuleNotBuiltError'
  }
}

/**
 * Resolve the module's declared `exports['./client']` to a file on disk.
 *
 * Declaring the export is not enough: a freshly installed module ships sources
 * until `pactor module build` runs, so the path can point at a file that does not
 * exist. Importing such a specifier fails deep inside the bundler with an opaque
 * "failed to resolve import" error; checking here turns it into an actionable
 * message naming the module and the missing artifact.
 */
export function resolveBuiltClientEntry(
  packageRoot: string,
  packageName: string,
  key: './client' | './styles.css' = './client'
): { specifier: string; file: string } | undefined {
  const exports = readExports(packageRoot)
  const declared = exports?.[key]
  if (declared === undefined) return undefined
  if (typeof declared !== 'string') {
    throw new ModuleNotBuiltError(
      `module "${packageName}" declares a non-string ${key} export`,
      packageName,
      packageRoot
    )
  }
  const file = join(packageRoot, declared.replace(/^\.\//, ''))
  if (!existsSync(file)) {
    throw new ModuleNotBuiltError(
      `module "${packageName}" is not built: ${key} resolves to ${declared}, which does not exist. ` +
        `Build it first (for a packed Pactor module: "pactor module build", then reinstall).`,
      packageName,
      file
    )
  }
  return { specifier: key === './client' ? `${packageName}/client` : `${packageName}/styles.css`, file }
}

/**
 * Resolve an installed package's root directory.
 *
 * Delegates to `@comlino/core/installed` so the web host (runtime module loading)
 * and the build tooling share one implementation. That helper also covers
 * packages whose `exports` map hides `./package.json` — every packed Pactor
 * module looks like that, and a plain `require.resolve` would fail.
 */
function resolvePackageRoot(
  requireFromApp: NodeJS.Require,
  appRoot: string,
  name: string
): string | undefined {
  return resolveInstalledPackage(name, { appRoot, requireFromApp })
}

/**
 * Modules declared by enabled extensions for this realm.
 *
 * Only artifacts present in `extensions.yaml` with the target enabled count:
 * a merely installed extension is inert until enabled, exactly as on the server.
 */
async function extensionModules(
  options: DiscoverOptions,
  warn: (message: string) => void
): Promise<ResolvedFrontendModule[]> {
  if (options.skipExtensions) return []
  // Extension state lives at the workspace root, which is not necessarily the
  // frontend project root (`apps/web`). Searching upward keeps the frontend
  // free of a hand-maintained module list.
  const workspaceRoot = options.workspaceRoot ?? findWorkspaceRoot(options.root)
  if (workspaceRoot === undefined) return []
  const desiredPath = options.extensionsFile ?? join(workspaceRoot, 'config', 'extensions.yaml')
  if (!existsSync(desiredPath)) return []
  const desired = await loadDesiredState(desiredPath)
  const enabled = Object.entries(desired.extensions).filter(
    ([, entry]) => entry.targets[options.target] === true
  )
  if (enabled.length === 0) return []

  const store = new ArtifactStore(options.storeRoot ?? join(workspaceRoot, 'extensions'), {
    allowUnsigned: true
  })
  const found: ResolvedFrontendModule[] = []
  for (const [extensionId, entry] of enabled) {
    let artifact
    try {
      artifact = await store.find(extensionId, entry.version)
    } catch (error) {
      warn(`cannot read extension artifact ${extensionId}@${entry.version}: ${(error as Error).message}`)
      continue
    }
    if (!artifact) {
      warn(`enabled extension ${extensionId}@${entry.version} is not installed; run "comlino extension install"`)
      continue
    }
    for (const module of artifact.manifest.frontend?.modules ?? []) {
      if (module.targets !== undefined && !module.targets.includes(options.target)) continue
      if (module.package !== undefined) {
        // Resolved against the application's node_modules, like config entries.
        const requireFromApp = createRequire(join(options.root, 'package.json'))
        const packageRoot = resolvePackageRoot(requireFromApp, options.root, module.package)
        if (!packageRoot) {
          warn(
            `extension ${extensionId} declares frontend module "${module.id}" from package ` +
              `"${module.package}", which is not installed; run "pnpm add ${module.package}"`
          )
          continue
        }
        if (!readExports(packageRoot)?.['./client']) {
          warn(
            `extension ${extensionId} module "${module.id}" (${module.package}) has no "./client" export; ` +
              'its pages load server-side but it contributes no client components'
          )
          continue
        }
        // Declared but unbuilt: fail with the module name instead of an opaque
        // bundler resolution error.
        const client = resolveBuiltClientEntry(packageRoot, module.package, './client')
        const styles = resolveBuiltClientEntry(packageRoot, module.package, './styles.css')
        const manifest = readManifest(packageRoot)
        found.push({
          id: typeof manifest?.id === 'string' ? manifest.id : module.id,
          version: typeof manifest?.version === 'string' ? manifest.version : artifact.version,
          packageName: module.package,
          moduleRoot: packageRoot,
          clientSpecifier: client?.specifier ?? `${module.package}/client`,
          ...(styles !== undefined ? { styleSpecifier: styles.specifier } : {}),
          digest: artifact.digest,
          source: 'extension'
        })
        continue
      }
      // A `path` module ships inside the artifact. Its client bundle is imported
      // by absolute path; the server loader serves its assets from the same root.
      const moduleRoot = resolve(artifact.path, module.path ?? '')
      const exports = readExports(moduleRoot)
      if (!exports?.['./client']) {
        warn(
          `extension ${extensionId} module "${module.id}" at ${module.path} has no "./client" export; ` +
            'its pages load server-side but it contributes no client components'
        )
        continue
      }
      const manifest = readManifest(moduleRoot)
      const distModule = join(moduleRoot, 'dist-module')
      found.push({
        id: typeof manifest?.id === 'string' ? manifest.id : module.id,
        version: typeof manifest?.version === 'string' ? manifest.version : artifact.version,
        packageName: extensionId,
        moduleRoot,
        clientSpecifier: join(distModule, String(exports['./client']).replace(/^\.\//, '')).replace(/\\/g, '/'),
        ...(exports['./styles.css']
          ? { styleSpecifier: join(distModule, String(exports['./styles.css']).replace(/^\.\//, '')).replace(/\\/g, '/') }
          : {}),
        digest: artifact.digest,
        source: 'extension'
      })
    }
  }
  return found
}

/**
 * Resolve every frontend module for one application target.
 *
 * Throws when a config-declared package is not installed: the app expects its
 * pages, and a bundle without it yields runtime 404s. YAML-only packages (no
 * `./client` export) are skipped with a warning — their pages still load.
 */
export async function discoverFrontendModules(options: DiscoverOptions): Promise<ResolvedFrontendModule[]> {
  const warn = (message: string): void => options.onWarning?.(message)
  const requireFromApp = createRequire(join(options.root, 'package.json'))
  const resolved: ResolvedFrontendModule[] = []
  const seen = new Map<string, ResolvedFrontendModule>()

  const add = (module: ResolvedFrontendModule): void => {
    const previous = seen.get(module.id)
    if (previous) {
      // The same module is reachable two ways: the application config names the
      // package, and an enabled extension declares it. Only the extension entry
      // carries the artifact digest, which is what detects a repack at the same
      // version — so keep the richer entry instead of simply the first one.
      if (previous.digest === undefined && module.digest !== undefined) {
        seen.set(module.id, module)
        resolved[resolved.indexOf(previous)] = module
        return
      }
      warn(
        `module "${module.id}" declared more than once (${previous.source}, ${module.source}); using the first`
      )
      return
    }
    seen.set(module.id, module)
    resolved.push(module)
  }

  for (const name of options.modules ?? []) {
    const packageRoot = resolvePackageRoot(requireFromApp, options.root, name)
    if (!packageRoot) {
      throw new ModuleDiscoveryError(
        `Frontend module "${name}" (config) is not installed`,
        `Run "pnpm add ${name}" in ${options.root}`
      )
    }
    if (!readExports(packageRoot)?.['./client']) {
      warn(
        `module "${name}" has no "./client" export (YAML-only); ` +
          'its pages load server-side but it contributes no client components'
      )
      continue
    }
    // Declaring `./client` is not enough: the artifact must exist on disk.
    const client = resolveBuiltClientEntry(packageRoot, name, './client')
    const styles = resolveBuiltClientEntry(packageRoot, name, './styles.css')
    const manifest = readManifest(packageRoot)
    add({
      id: typeof manifest?.id === 'string' ? manifest.id : name,
      version: typeof manifest?.version === 'string' ? manifest.version : '0.0.0',
      packageName: name,
      moduleRoot: packageRoot,
      clientSpecifier: client?.specifier ?? `${name}/client`,
      ...(styles !== undefined ? { styleSpecifier: styles.specifier } : {}),
      source: 'config'
    })
  }

  for (const module of await extensionModules(options, warn)) add(module)

  for (const entry of options.overrides ?? []) {
    const packageRoot = resolvePackageRoot(requireFromApp, options.root, entry.package)
    if (!packageRoot) {
      throw new ModuleDiscoveryError(
        `Frontend module override "${entry.package}" is not installed`,
        `Run "pnpm add ${entry.package}" in ${options.root}`
      )
    }
    const manifest = readManifest(packageRoot)
    const exports = readExports(packageRoot)
    add({
      id: typeof manifest?.id === 'string' ? manifest.id : entry.package,
      version: typeof manifest?.version === 'string' ? manifest.version : '0.0.0',
      packageName: entry.package,
      moduleRoot: packageRoot,
      clientSpecifier: `${entry.package}/client`,
      ...(exports?.['./styles.css'] ? { styleSpecifier: `${entry.package}/styles.css` } : {}),
      source: 'override'
    })
  }

  // Deterministic order keeps the generated import table and last-wins conflict
  // resolution stable across builds and machines.
  return resolved.sort((a, b) => a.id.localeCompare(b.id))
}
