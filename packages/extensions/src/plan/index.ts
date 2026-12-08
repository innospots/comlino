/**
 * Side-effect-free deployment planning.
 *
 * Compares desired state, installed artifacts and the current lock, then emits
 * INSTALL/UPGRADE/DOWNGRADE/REPLACE/REMOVE/ENABLE/DISABLE/MIGRATE/REBUILD_CLIENT
 * actions. apply() must revalidate the plan and artifact digests.
 */
import { createHash } from 'node:crypto'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import semver from 'semver'
import type { Realm } from '@comlino/base'
import type { InstalledArtifact } from '../store/index.js'
import type { DesiredExtensions, ExtensionLock, LockedExtension } from './state.js'
import { buildLock } from './state.js'
import { resolveExtensions, type FrameworkCompatibility, type ResolutionResult } from '../resolve/index.js'

/** Deployment actions emitted by a plan. */
export type PlanActionType =
  | 'INSTALL'
  | 'UPGRADE'
  | 'DOWNGRADE'
  | 'REPLACE'
  | 'REMOVE'
  | 'ENABLE'
  | 'DISABLE'
  | 'MIGRATE'
  | 'REBUILD_CLIENT'

/** One side-effect-free deployment action. */
export interface PlanAction {
  /** Action category; apply handles only install/upgrade/enable lock writes. */
  type: PlanActionType
  /** Extension id, or "client" for REBUILD_CLIENT. */
  id: string
  fromVersion?: string
  toVersion?: string
  /** Artifact digest expected at apply time. */
  digest?: string
  targets?: Realm[]
  reason?: string
}

/** Reviewable deployment plan and the next lock snapshot. */
export interface ExtensionPlan {
  schemaVersion: '1.0'
  planId: string
  revision: string
  createdAt: string
  expiresAt: string
  framework: FrameworkCompatibility
  target: Realm
  actions: PlanAction[]
  warnings: string[]
  optionalMissing: ResolutionResult['optionalMissing']
  nextLock: ExtensionLock
}

/** Inputs used to compute a deployment plan. */
export interface PlanInput {
  desired: DesiredExtensions
  artifacts: ReadonlyArray<InstalledArtifact>
  lock: ExtensionLock
  framework: FrameworkCompatibility
  /** Optional migration ids already applied, used to schedule MIGRATE. */
  appliedMigrations?: ReadonlySet<string>
  ttlMs?: number
  now?: Date
  /**
   * Project root used to relativize artifact URIs recorded in the lock.
   *
   * A lock is a reproducible deployment record shared across machines, so an
   * absolute path from the machine that produced it is meaningless everywhere
   * else (and leaks local directory layout). URIs under this root are stored
   * relative to it; anything outside stays as given.
   */
  root?: string
}

/** Store an artifact source URI relative to the project when it lives inside it. */
function relativeUri(uri: string, root: string | undefined): string {
  if (root === undefined) return uri
  const absoluteRoot = resolve(root)
  const absolute = resolve(uri)
  if (absolute === absoluteRoot) return '.'
  const rel = relative(absoluteRoot, absolute)
  // `..` means the artifact came from outside the project; keep it absolute
  // rather than emitting a path that points past the root.
  if (rel.startsWith('..') || isAbsolute(rel)) return uri
  return rel.split(sep).join('/')
}

function planId(revision: string, actions: PlanAction[]): string {
  return `plan-${createHash('sha256').update(`${revision}:${JSON.stringify(actions)}`).digest('hex').slice(0, 24)}`
}

/**
 * Produce a side-effect-free deployment plan. It never mutates the store,
 * desired state, lock or database. `apply` revalidates the plan before acting.
 */
export function createPlan(input: PlanInput): ExtensionPlan {
  const resolution = resolveExtensions(input.desired, input.artifacts, input.framework)
  const lockById = new Map(input.lock.extensions.map((extension) => [extension.id, extension]))
  const actions: PlanAction[] = []
  const nextEntries: LockedExtension[] = []
  const desiredIds = new Set(Object.keys(input.desired.extensions))
  const resolvedVersions = new Map(resolution.order.map((entry) => [entry.id, entry.version]))
  let clientChanged = false

  for (const resolved of resolution.order) {
    const existing = lockById.get(resolved.id)
    const manifest = resolved.artifact.manifest
    const desiredTargets = Object.entries(input.desired.extensions[resolved.id]?.targets ?? {})
      .filter(([, enabled]) => enabled === true)
      .map(([target]) => target as Realm)
    // A required dependency is not necessarily listed in desired state. It is
    // still installed for the target being planned; otherwise the lock cannot
    // represent the resolved graph (targets requires at least one item).
    const targets = desiredTargets.length > 0 ? desiredTargets : [input.framework.target]
    const lockedTargets = existing?.targets ?? []
    let replaced = false
    if (!existing) {
      actions.push({
        type: 'INSTALL',
        id: resolved.id,
        toVersion: resolved.version,
        digest: resolved.artifact.digest,
        targets
      })
    } else if (existing.version !== resolved.version) {
      actions.push({
        type: semver.lt(resolved.version, existing.version) ? 'DOWNGRADE' : 'UPGRADE',
        id: resolved.id,
        fromVersion: existing.version,
        toVersion: resolved.version,
        digest: resolved.artifact.digest,
        targets
      })
    } else if (existing.digest !== resolved.artifact.digest) {
      replaced = true
      actions.push({
        type: 'REPLACE',
        id: resolved.id,
        fromVersion: existing.version,
        toVersion: resolved.version,
        digest: resolved.artifact.digest,
        targets
      })
    }
    if (existing) {
      const added = targets.filter((target) => !lockedTargets.includes(target))
      if (added.length > 0) actions.push({ type: 'ENABLE', id: resolved.id, targets: added })
      const removed = lockedTargets.filter((target) => !targets.includes(target))
      if (removed.length > 0) actions.push({ type: 'DISABLE', id: resolved.id, targets: removed })
    }
    if (manifest.persistence && manifest.persistence.migrations) {
      const prefix = `${resolved.id}:`
      // `appliedMigrations` contains applied logical migration ids
      // (for example `example.customer:001_customer`). We can only infer
      // whether this extension has ever run a migration; the migration job
      // remains responsible for checking newly added files.
      const hasAppliedMigration = input.appliedMigrations
        ? [...input.appliedMigrations].some((id) => id.startsWith(prefix))
        : true
      if (!existing || existing.version !== resolved.version) {
        actions.push({
          type: 'MIGRATE',
          id: resolved.id,
          toVersion: resolved.version,
          reason: 'new or upgraded artifact declares migrations'
        })
      } else if (!hasAppliedMigration) {
        actions.push({ type: 'MIGRATE', id: resolved.id, toVersion: resolved.version })
      }
    }
    if (manifest.frontend && (!existing || existing.version !== resolved.version || replaced)) {
      clientChanged = true
    }
    const dependencies: Record<string, string> = {}
    for (const dependencyId of Object.keys(manifest.dependencies?.extensions ?? {})) {
      const version = resolvedVersions.get(dependencyId)
      if (!version) {
        throw new Error(`Resolved graph is missing dependency ${dependencyId} required by ${resolved.id}`)
      }
      dependencies[dependencyId] = version
    }
    const artifactSource = resolved.artifact.source ?? { type: 'local', uri: resolved.artifact.path }
    nextEntries.push({
      id: resolved.id,
      version: resolved.version,
      digest: resolved.artifact.digest,
      // Relative URIs keep the lock portable across machines and checkouts.
      source: { ...artifactSource, uri: relativeUri(artifactSource.uri, input.root) },
      targets,
      dependencies
    })
  }

  for (const locked of input.lock.extensions) {
    if (desiredIds.has(locked.id)) continue
    if (!locked.targets.includes(input.framework.target)) continue
    actions.push({ type: 'REMOVE', id: locked.id, fromVersion: locked.version, targets: locked.targets })
  }

  if (clientChanged) {
    actions.push({ type: 'REBUILD_CLIENT', id: 'client', reason: 'frontend modules changed' })
  }
  const nextLock = buildLock(nextEntries)
  const now = input.now ?? new Date()
  return {
    schemaVersion: '1.0',
    planId: planId(`${input.lock.revision}->${nextLock.revision}`, actions),
    revision: nextLock.revision,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + (input.ttlMs ?? 15 * 60 * 1000)).toISOString(),
    framework: input.framework,
    target: input.framework.target,
    actions,
    warnings: resolution.warnings,
    optionalMissing: resolution.optionalMissing,
    nextLock
  }
}

/** Reject unsupported or expired plans before apply. */
export function validatePlan(plan: ExtensionPlan, now = new Date()): void {
  if (plan.schemaVersion !== '1.0') throw new Error('Unsupported plan schema version')
  if (plan.expiresAt && new Date(plan.expiresAt) <= now) throw new Error('Deployment plan has expired')
}
