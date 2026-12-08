/**
 * Deployment-time extension loading.
 *
 * Resolves the enabled desired graph for one target, loads contribution sources and
 * Cordis components from the immutable store, and fails closed on missing or
 * incompatible artifacts. It does not migrate or execute activation hooks.
 */
import { join } from 'node:path'
import type { Realm } from '@comlino/base'
import type { ContributionSource, ComlinoComponentDefinition } from '@comlino/core/runtime'
import { ArtifactStore } from '../store/index.js'
import { loadDesiredState, loadLock } from '../plan/state.js'
import { resolveExtensions, type FrameworkCompatibility } from '../resolve/index.js'
import { loadContributionSource, loadExtensionComponent } from '../contributions/index.js'
import type { InstalledArtifact } from '../store/index.js'

/** Enabled extension graph prepared for ComlinoApplication startup. */
export interface LoadedDeployment {
  artifacts: InstalledArtifact[]
  sources: ContributionSource[]
  components: ComlinoComponentDefinition[]
  warnings: string[]
  optionalMissing: Array<{ id: string; range: string; requiredBy: string }>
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
  /** Override the default `<root>/config/extensions.lock.yaml` path. */
  lockPath?: string
}): Promise<LoadedDeployment> {
  const store = new ArtifactStore(join(options.root, 'extensions'), { allowUnsigned: options.allowUnsigned ?? false })
  const [desired, artifacts] = await Promise.all([
    loadDesiredState(join(options.root, 'config', 'extensions.yaml')),
    store.list()
  ])
  const enabledIds = new Set(
    Object.entries(desired.extensions)
      .filter(([, entry]) => entry.targets[options.target] === true)
      .map(([id]) => id)
  )
  if (enabledIds.size === 0) {
    return { artifacts: [], sources: [], components: [], warnings: [], optionalMissing: [] }
  }
  const resolution = resolveExtensions(desired, artifacts, {
    comlino: options.frameworkVersion ?? '1.0.0',
    cordis: options.cordisVersion,
    pactor: options.pactorVersion,
    database: options.database,
    target: options.target
  })
  if (options.verifyLock) {
    const lock = await loadLock(options.lockPath ?? join(options.root, 'config', 'extensions.lock.yaml'))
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
  for (const resolved of resolution.order) {
    const artifact = resolved.artifact
    loaded.push(artifact)
    const declaredModules = (artifact.manifest.frontend?.modules ?? []).filter((entry) =>
      entry.targets.includes(options.target)
    )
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
  }
  return {
    artifacts: loaded,
    sources,
    components,
    warnings: resolution.warnings,
    optionalMissing: resolution.optionalMissing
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
