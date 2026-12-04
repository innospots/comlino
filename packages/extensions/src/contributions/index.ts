/**
 * Compiled extension entry loading.
 *
 * Only ESM files inside an already-validated immutable artifact are imported.
 * Contributions are pure declarations collected before startup; components are
 * mounted as ordinary Cordis components.
 */
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import type { Realm } from '@comlino/base'
import type { ContributionSource, ContributionRegistrar } from '@comlino/core/runtime'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { InstalledArtifact } from '../store/index.js'

/** Raised when a compiled extension entry is missing, escapes its artifact or exports an invalid shape. */
export class ContributionLoadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ContributionLoadError'
  }
}

function insideArtifact(artifact: InstalledArtifact, relativePath: string): string {
  const path = resolve(artifact.path, relativePath)
  if (!path.startsWith(`${artifact.path}/`) && path !== artifact.path) {
    throw new ContributionLoadError(`Component path escapes artifact root: ${relativePath}`)
  }
  if (!existsSync(path)) throw new ContributionLoadError(`Component entry not found: ${relativePath}`)
  return path
}

type ContributionModule = {
  contribute?: (registrar: ContributionRegistrar) => void | Promise<void>
  default?: { contribute?: (registrar: ContributionRegistrar) => void | Promise<void> } | ((registrar: ContributionRegistrar) => void | Promise<void>)
}

/**
 * Load the compiled pure-declaration contribution entry. Import is trusted
 * in-process code; all artifact checks happened before this call.
 */
export async function loadContributionSource(
  artifact: InstalledArtifact,
  target: Realm,
  componentId = 'server'
): Promise<ContributionSource> {
  const backend = artifact.manifest.backend
  if (!backend) throw new ContributionLoadError(`${artifact.id} has no backend contributions`)
  const entry = insideArtifact(artifact, backend.contributions)
  let module: ContributionModule
  try {
    module = (await import(`${pathToFileURL(entry).href}?v=${encodeURIComponent(artifact.digest)}`)) as ContributionModule
  } catch (error) {
    throw new ContributionLoadError(`Cannot import contributions for ${artifact.id}: ${(error as Error).message}`)
  }
  const contribute =
    module.contribute ??
    (typeof module.default === 'function' ? module.default : module.default?.contribute)
  if (!contribute) throw new ContributionLoadError(`Contributions entry for ${artifact.id} does not export contribute()`)
  return {
    extensionId: artifact.id,
    componentId,
    version: artifact.version,
    targets: [target],
    baseDirectory: artifact.path,
    contribute: (registrar) => contribute(registrar)
  }
}

type ComponentModule = {
  default?: unknown
  apply?: unknown
}

/**
 * Load a runtime component for a target. Only compiled ESM is imported; the
 * framework never evaluates manifest strings or remote code.
 */
export async function loadExtensionComponent(
  artifact: InstalledArtifact,
  target: Realm
): Promise<ComlinoComponentDefinition> {
  const components = artifact.manifest.backend?.components
  if (!components) throw new ContributionLoadError(`${artifact.id} has no backend component`)
  const entry = components[target] ?? components.shared
  if (!entry) throw new ContributionLoadError(`${artifact.id} does not provide a ${target} component`)
  const path = insideArtifact(artifact, entry)
  const module = (await import(`${pathToFileURL(path).href}?v=${encodeURIComponent(artifact.digest)}`)) as ComponentModule
  const candidate = module.default ?? module
  if (typeof candidate === 'function') {
    return {
      id: `extension:${artifact.id}`,
      version: artifact.version,
      targets: [target],
      inject: [...(((candidate as unknown as { inject?: string[] }).inject) ?? [])],
      provides: [...(((candidate as unknown as { provide?: string | string[] }).provide) ?? [])].flat(),
      apply: candidate as ComlinoComponentDefinition['apply']
    }
  }
  if (candidate && typeof candidate === 'object' && typeof (candidate as { apply?: unknown }).apply === 'function') {
    return {
      ...(candidate as ComlinoComponentDefinition),
      id: `extension:${artifact.id}`,
      version: artifact.version,
      targets: [target]
    }
  }
  throw new ContributionLoadError(`Component entry for ${artifact.id} does not export a component`)
}

/** Build contribution sources for every enabled installed artifact. */
export async function loadEnabledContributions(
  artifacts: ReadonlyArray<InstalledArtifact>,
  target: Realm,
  enabledIds: ReadonlySet<string>
): Promise<ContributionSource[]> {
  const sources: ContributionSource[] = []
  for (const artifact of artifacts) {
    if (!enabledIds.has(artifact.id)) continue
    if (!artifact.manifest.backend) continue
    if (!artifact.manifest.targets.includes(target)) continue
    sources.push(await loadContributionSource(artifact, target))
  }
  return sources
}
