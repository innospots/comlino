/**
 * Extension dependency resolution.
 *
 * Matches SemVer ranges against installed immutable artifacts, enforces one version
 * per extension, detects cycles/missing/conflicts, degrades optional dependencies
 * explicitly, checks framework/target/database compatibility and returns a stable
 * topological order.
 */
import semver from 'semver'
import type { Realm } from '@comlino/base'
import type { DatabaseDriver } from '@comlino/core/config'
import type { InstalledArtifact } from '../store/index.js'
import type { DesiredExtensions } from '../plan/state.js'

/** Host versions and target/database constraints. */
export interface FrameworkCompatibility {
  comlino: string
  cordis?: string
  pactor?: string
  database: 'sqlite' | 'mysql' | 'postgresql'
  target: Realm
}

/** One selected immutable artifact and its dependency provenance. */
export interface ResolvedExtension {
  id: string
  version: string
  artifact: InstalledArtifact
  requiredBy: string[]
  optional: boolean
}

/** Deterministic dependency order plus optional-degradation details. */
export interface ResolutionResult {
  order: ResolvedExtension[]
  optionalMissing: Array<{ id: string; range: string; requiredBy: string }>
  warnings: string[]
}

/** Dependency/version/compatibility resolution failure. */
export class ResolutionError extends Error {
  constructor(
    message: string,
    readonly issues: ReadonlyArray<{ code: string; id?: string; message: string }>
  ) {
    super(`${message}: ${issues.map((entry) => entry.message).join('; ')}`)
    this.name = 'ResolutionError'
  }
}

function databaseCompatible(artifact: InstalledArtifact, database: string): boolean {
  return artifact.manifest.compatibility.databases.includes(database as DatabaseDriver)
}

function rangeSatisfied(version: string, range: string): boolean {
  try {
    return semver.satisfies(version, range, { includePrerelease: true })
  } catch {
    return false
  }
}

/**
 * Resolve the dependency graph from desired state + installed immutable
 * artifacts. One version per extension; required dependencies must be present;
 * optional dependencies degrade explicitly. Deterministic topological order.
 */
export function resolveExtensions(
  desired: DesiredExtensions,
  artifacts: ReadonlyArray<InstalledArtifact>,
  framework: FrameworkCompatibility
): ResolutionResult {
  const byId = new Map<string, Map<string, InstalledArtifact>>()
  for (const artifact of artifacts) {
    const versions = byId.get(artifact.id) ?? new Map()
    versions.set(artifact.version, artifact)
    byId.set(artifact.id, versions)
  }
  const issues: Array<{ code: string; id?: string; message: string }> = []
  const warnings: string[] = []
  const optionalMissing: ResolutionResult['optionalMissing'] = []
  const selected = new Map<string, ResolvedExtension>()
  const ordered: ResolvedExtension[] = []
  const emitted = new Set<string>()
  const visiting = new Set<string>()

  const select = (id: string, range: string, requiredBy: string, optional: boolean): ResolvedExtension | undefined => {
    const existing = selected.get(id)
    if (existing) {
      if (!rangeSatisfied(existing.version, range)) {
        issues.push({
          code: 'VERSION_CONFLICT',
          id,
          message: `${id}@${existing.version} does not satisfy ${range} required by ${requiredBy}`
        })
      }
      return existing
    }
    const desiredEntry = desired.extensions[id]
    const versions = byId.get(id)
    if (!versions || versions.size === 0) {
      if (optional) {
        optionalMissing.push({ id, range, requiredBy })
        return undefined
      }
      issues.push({ code: 'MISSING_ARTIFACT', id, message: `${id} is not installed (required by ${requiredBy})` })
      return undefined
    }
    let artifact: InstalledArtifact | undefined
    if (desiredEntry) {
      artifact = versions.get(desiredEntry.version)
      if (!artifact) {
        issues.push({
          code: 'MISSING_VERSION',
          id,
          message: `${id}@${desiredEntry.version} is not installed`
        })
        return undefined
      }
    } else {
      const candidates = [...versions.values()].filter((entry) => rangeSatisfied(entry.version, range))
      artifact = candidates.sort((a, b) => semver.rcompare(a.version, b.version))[0]
      if (!artifact) {
        if (optional) {
          optionalMissing.push({ id, range, requiredBy })
          return undefined
        }
        issues.push({
          code: 'NO_MATCHING_VERSION',
          id,
          message: `No installed version of ${id} satisfies ${range} required by ${requiredBy}`
        })
        return undefined
      }
      warnings.push(`${id}@${artifact.version} was included as a required dependency of ${requiredBy}`)
    }
    if (!rangeSatisfied(artifact.version, range)) {
      issues.push({
        code: 'VERSION_CONFLICT',
        id,
        message: `${id}@${artifact.version} does not satisfy ${range} required by ${requiredBy}`
      })
      return undefined
    }
    const resolved: ResolvedExtension = {
      id,
      version: artifact.version,
      artifact,
      requiredBy: [requiredBy],
      optional
    }
    selected.set(id, resolved)
    return resolved
  }

  const visit = (id: string, range: string, requiredBy: string, optional: boolean): void => {
    if (visiting.has(id)) {
      issues.push({ code: 'DEPENDENCY_CYCLE', id, message: `Dependency cycle includes ${id}` })
      return
    }
    const resolved = select(id, range, requiredBy, optional)
    if (!resolved) return
    if (resolved.requiredBy.length > 1 && !resolved.requiredBy.includes(requiredBy)) {
      resolved.requiredBy.push(requiredBy)
    }
    if (visiting.has(id)) return
    visiting.add(id)
    const manifest = resolved.artifact.manifest
    for (const [dependencyId, dependencyRange] of Object.entries(manifest.dependencies?.extensions ?? {})) {
      visit(dependencyId, dependencyRange, id, false)
    }
    for (const [dependencyId, dependencyRange] of Object.entries(manifest.dependencies?.optionalExtensions ?? {})) {
      if (desired.extensions[dependencyId] || byId.has(dependencyId)) {
        visit(dependencyId, dependencyRange, id, true)
      } else {
        optionalMissing.push({ id: dependencyId, range: dependencyRange, requiredBy: id })
      }
    }
    visiting.delete(id)
    if (!emitted.has(id)) {
      emitted.add(id)
      ordered.push(resolved)
    }
  }

  for (const [id, entry] of Object.entries(desired.extensions).sort(([a], [b]) => a.localeCompare(b))) {
    if (entry.targets[framework.target] !== true) continue
    visit(id, entry.version, 'desired', false)
  }
  if (issues.length > 0) throw new ResolutionError('Extension dependency resolution failed', issues)

  // Compatibility checks on the selected set.
  for (const extension of selected.values()) {
    const manifest = extension.artifact.manifest
    if (!semver.satisfies(framework.comlino, manifest.compatibility.comlino, { includePrerelease: true })) {
      issues.push({
        code: 'INCOMPATIBLE_FRAMEWORK',
        id: extension.id,
        message: `${extension.id}@${extension.version} requires comlino ${manifest.compatibility.comlino}`
      })
    }
    if (framework.cordis && manifest.compatibility.cordis && !semver.satisfies(framework.cordis, manifest.compatibility.cordis, { includePrerelease: true })) {
      issues.push({
        code: 'INCOMPATIBLE_CORDIS',
        id: extension.id,
        message: `${extension.id} requires cordis ${manifest.compatibility.cordis}`
      })
    }
    if (framework.pactor && manifest.compatibility.pactor && !semver.satisfies(framework.pactor, manifest.compatibility.pactor, { includePrerelease: true })) {
      issues.push({
        code: 'INCOMPATIBLE_PACTOR',
        id: extension.id,
        message: `${extension.id} requires pactor ${manifest.compatibility.pactor}`
      })
    }
    if (!manifest.targets.includes(framework.target)) {
      issues.push({
        code: 'TARGET_UNSUPPORTED',
        id: extension.id,
        message: `${extension.id} does not support target ${framework.target}`
      })
    }
    if (!databaseCompatible(extension.artifact, framework.database)) {
      issues.push({
        code: 'DATABASE_UNSUPPORTED',
        id: extension.id,
        message: `${extension.id} does not support database ${framework.database}`
      })
    }
  }
  if (issues.length > 0) throw new ResolutionError('Extension compatibility validation failed', issues)

  // Stable topological order; selected insertion already follows dependencies.
  return { order: ordered, optionalMissing, warnings }
}

/** Check reverse dependencies before disabling/uninstalling an extension. */
export function reverseDependencies(
  desired: DesiredExtensions,
  artifacts: ReadonlyArray<InstalledArtifact>,
  id: string,
  target: Realm
): string[] {
  const dependents: string[] = []
  for (const artifact of artifacts) {
    if (artifact.id === id) continue
    if (desired.extensions[artifact.id]?.targets[target] !== true) continue
    const dependencyRange = artifact.manifest.dependencies?.extensions?.[id]
    if (dependencyRange && desired.extensions[id]) dependents.push(artifact.id)
  }
  return dependents.sort()
}
