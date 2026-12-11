/**
 * Deployment-time extension loading.
 *
 * Resolves the enabled desired graph for one target, loads contribution sources and
 * Cordis components from the immutable store, and fails closed on missing or
 * incompatible artifacts. It does not migrate or execute activation hooks.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { parse as parseYaml } from 'yaml'
import type { Realm } from '@comlino/base'
import type { ContributionSource, ComlinoComponentDefinition } from '@comlino/core/runtime'
import { ArtifactStore } from '../store/index.js'
import { loadDesiredState, loadLock } from '../plan/state.js'
import { resolveExtensions, type FrameworkCompatibility } from '../resolve/index.js'
import { loadContributionSource, loadExtensionComponent } from '../contributions/index.js'
import type { InstalledArtifact } from '../store/index.js'
import { resourceDeclarationSchema } from '../manifest/resource-declaration.schema.js'
import type { ResourceCatalogDeclaration } from '@comlino/core/runtime'

const ajv: any = new (Ajv2020 as unknown as new (options: unknown) => unknown)({ allErrors: true, strict: false })
const validateResourceDeclaration = ajv.compile(resourceDeclarationSchema) as ((value: unknown) => boolean) & {
  errors?: Array<{ instancePath?: string; message?: string }> | null
}

/** Enabled extension graph prepared for ComlinoApplication startup. */
export interface LoadedDeployment {
  artifacts: InstalledArtifact[]
  sources: ContributionSource[]
  components: ComlinoComponentDefinition[]
  warnings: string[]
  optionalMissing: Array<{ id: string; range: string; requiredBy: string }>
  /**
   * Frontend module id -> artifact digest for every loaded artifact.
   *
   * Keyed by the **module** id, not the extension id: the client bundle records
   * modules, while the lock records extensions, and a repack keeps the version
   * but changes the bytes. `webComponent` needs this to tell whether the served
   * modules are the ones the browser was built against.
   */
  moduleDigests: ReadonlyMap<string, string>
}

/**
 * Load enabled extensions for one application target from the immutable store.
 * Contributions are collected before startup; runtime components are mounted
 * as ordinary Cordis components. Missing/incompatible graphs fail closed.
 */
export async function loadDeployment(options: {
  root: string
  target: Realm
  database: FrameworkCompatibility['database']
  frameworkVersion?: string
  cordisVersion?: string
  pactorVersion?: string
  /** Development only; production should require a trust root. */
  allowUnsigned?: boolean
  /** Fail when the resolved graph does not match the approved lock. */
  verifyLock?: boolean
  /**
   * Immutable artifact store root. Defaults to `<root>/extensions`.
   *
   * The store must be the same directory the installer wrote to. In a monorepo
   * the CLI runs from the workspace root (`<ws>/extensions`) while the app runs
   * from `<ws>/apps/<realm>`; `package.json:comlino` or the application config
   * carries the resolved path so both sides agree.
   */
  storeRoot?: string
  /** Override the default `<root>/config/extensions.yaml` path. */
  desiredPath?: string
  /** Override the default `<root>/config/extensions.lock.yaml` path. */
  lockPath?: string
}): Promise<LoadedDeployment> {
  const store = new ArtifactStore(options.storeRoot ?? join(options.root, 'extensions'), {
    allowUnsigned: options.allowUnsigned ?? false
  })
  const lockPath = options.lockPath ?? join(options.root, 'config', 'extensions.lock.yaml')
  const [desired, installed, lock] = await Promise.all([
    loadDesiredState(options.desiredPath ?? join(options.root, 'config', 'extensions.yaml')),
    store.list(),
    loadLock(lockPath)
  ])
  const enabledIds = new Set(
    Object.entries(desired.extensions)
      .filter(([, entry]) => entry.targets[options.target] === true)
      .map(([id]) => id)
  )
  if (enabledIds.size === 0) {
    return {
      artifacts: [],
      sources: [],
      components: [],
      warnings: [],
      optionalMissing: [],
      moduleDigests: new Map()
    }
  }
  // The lock is authoritative for artifact identity, not just a post-check.
  //
  // The store keeps every installed digest under `<id>/<version>/`, so several
  // artifacts can share one version (a repacked artifact keeps its version but
  // changes its digest). `store.list()` returns them in directory order, which
  // would make "which bytes run" depend on filesystem ordering. Pin each id to
  // the digest the reviewed plan approved instead.
  const lockedDigests = new Map(
    lock.extensions
      .filter((entry) => entry.targets.includes(options.target))
      .map((entry) => [entry.id, entry.digest])
  )
  const artifacts =
    lockedDigests.size === 0
      ? installed
      : installed.filter((artifact) => {
          const pinned = lockedDigests.get(artifact.id)
          // Keep unlisted ids for resolveExtensions to report, but for a pinned
          // id keep only the approved digest.
          return pinned === undefined ? true : pinned === artifact.digest
        })
  const resolution = resolveExtensions(desired, artifacts, {
    comlino: options.frameworkVersion ?? '1.0.0',
    cordis: options.cordisVersion,
    pactor: options.pactorVersion,
    database: options.database,
    target: options.target
  })
  if (options.verifyLock) {
    const lockedById = new Map(lock.extensions.map((entry) => [entry.id, entry]))
    const resolvedIds = new Set(resolution.order.map((entry) => entry.id))
    for (const resolved of resolution.order) {
      const locked = lockedById.get(resolved.id)
      if (
        !locked ||
        locked.version !== resolved.version ||
        locked.digest !== resolved.artifact.digest ||
        !locked.targets.includes(options.target)
      ) {
        throw new Error(
          `Deployment lock mismatch for ${resolved.id}@${resolved.version}; run extension plan/apply first`
        )
      }
    }
    for (const locked of lock.extensions) {
      if (locked.targets.includes(options.target) && !resolvedIds.has(locked.id)) {
        throw new Error(`Deployment lock contains unplanned extension ${locked.id}@${locked.version}`)
      }
    }
  }
  const sources: ContributionSource[] = []
  const components: ComlinoComponentDefinition[] = []
  const loaded: InstalledArtifact[] = []
  // Frontend module id -> digest. Recorded per declared module rather than per
  // extension so the web layer can compare it with the bundle manifest, which
  // lists modules. A module declared by two extensions keeps the first.
  const moduleDigests = new Map<string, string>()
  for (const resolved of resolution.order) {
    const artifact = resolved.artifact
    loaded.push(artifact)
    const declaredModules = (artifact.manifest.frontend?.modules ?? []).filter((entry) =>
      entry.targets.includes(options.target)
    )
    for (const declared of declaredModules) {
      if (!moduleDigests.has(declared.id)) moduleDigests.set(declared.id, artifact.digest)
    }
    if (artifact.manifest.backend?.contributions) {
      sources.push(await loadContributionSource(artifact, options.target))
    }
    if (declaredModules.length > 0) {
      // Manifest-declared Pactor modules become their own contribution source:
      // a UI-only extension has no compiled entry, and a backend extension must
      // not have to repeat its own manifest inside contributions.js.
      sources.push(declaredModuleSource(artifact, options.target, declaredModules))
    }
    if (artifact.manifest.backend?.components) {
      components.push(await loadExtensionComponent(artifact, options.target))
    }
    const resources = await loadResourceDeclaration(artifact, options.target)
    if (resources !== undefined) sources.push(resources)
  }
  return {
    artifacts: loaded,
    sources,
    components,
    warnings: resolution.warnings,
    optionalMissing: resolution.optionalMissing,
    moduleDigests
  }
}

/** Load an optional `plugin-declaration.yaml` from the artifact root and expose it as a contribution. */
async function loadResourceDeclaration(
  artifact: InstalledArtifact,
  target: Realm
): Promise<ContributionSource | undefined> {
  const path = [
    join(artifact.path, 'plugin-declaration.yaml'),
    join(artifact.path, 'resources', 'plugin-declaration.yaml'),
    join(artifact.path, 'META-INF', 'innos-resources', 'plugin-declaration.yaml')
  ].find((candidate) => existsSync(candidate))
  if (path === undefined) return undefined
  const value = parseYaml(await readFile(path, 'utf8')) as unknown
  if (!validateResourceDeclaration(value)) {
    const details = (validateResourceDeclaration.errors ?? [])
      .map((error) => `${error.instancePath ?? '/'} ${error.message ?? 'invalid'}`)
      .join('; ')
    throw new Error(`Invalid plugin-declaration.yaml for ${artifact.id}: ${details}`)
  }
  const declaration = value as ResourceCatalogDeclaration
  return {
    extensionId: artifact.id,
    componentId: 'resources',
    version: artifact.version,
    targets: [target],
    baseDirectory: artifact.path,
    contribute: (registrar) => registrar.resourceCatalog(declaration)
  }
}

/** Build a contribution source that only declares the manifest's frontend modules. */
function declaredModuleSource(
  artifact: InstalledArtifact,
  target: Realm,
  modules: ReadonlyArray<{ id: string; package?: string; path?: string; targets: Realm[] }>
): ContributionSource {
  return {
    extensionId: artifact.id,
    componentId: 'frontend',
    version: artifact.version,
    targets: [target],
    baseDirectory: artifact.path,
    contribute: (registrar) => {
      registrar.modules(
        modules.map((entry) => ({
          id: entry.id,
          ...(entry.package !== undefined ? { package: entry.package } : {}),
          ...(entry.path !== undefined ? { path: entry.path } : {}),
          targets: entry.targets
        }))
      )
    }
  }
}
