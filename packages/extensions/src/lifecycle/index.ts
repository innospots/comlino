/**
 * Extension installer and lifecycle coordinator.
 *
 * Separates acquisition/verification/installation from desired state, plan/apply
 * and runtime activation. Plans are side-effect free; apply only commits the lock.
 * Production deployment is expected to run these steps from a controlled job.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import semver from 'semver'
import type { Realm } from '@comlino/base'
import { validateExtensionDirectory, loadManifest, type ExtensionManifest } from '../manifest/index.js'
import { ArtifactStore, type ArtifactSource, type InstalledArtifact, type ArtifactSignature } from '../store/index.js'
import { extractArchive } from '../source/archive.js'
import { reverseDependencies, resolveExtensions } from '../resolve/index.js'
import {
  buildLock,
  enabledFor,
  loadDesiredState,
  loadLock,
  removeDesired,
  saveDesiredState,
  saveLock,
  setDesired,
  setDesiredTarget,
  type DesiredExtensions,
  type ExtensionLock
} from '../plan/state.js'
import { createPlan, validatePlan, type ExtensionPlan } from '../plan/index.js'
import type { FrameworkCompatibility } from '../resolve/index.js'
import { ActivationManager } from '../activate/index.js'
import { fetchGitSource, fetchNpmSource } from '../source/remote.js'

/** Lifecycle operations recorded for CLI and read-only admin views. */
export type OperationType = 'ACQUIRE' | 'VERIFY' | 'INSTALL' | 'ENABLE' | 'DISABLE' | 'UPGRADE' | 'REMOVE' | 'APPLY'

/** One append-only lifecycle operation. */
export interface OperationRecord {
  operationId: string
  type: OperationType
  extensionId: string
  version?: string
  digest?: string
  success: boolean
  code?: string
  message?: string
  createdAt: Date
}

/** In-memory append-only log used by the CLI and local tooling. */
export class OperationLog {
  private readonly records: OperationRecord[] = []
  /** Append one operation record. */
  add(record: Omit<OperationRecord, 'operationId' | 'createdAt'> & { operationId?: string }): OperationRecord {
    const entry: OperationRecord = {
      ...record,
      operationId: record.operationId ?? `op-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`,
      createdAt: new Date()
    }
    this.records.push(entry)
    return entry
  }
  /** Return a copy of recorded operations. */
  list(): ReadonlyArray<OperationRecord> {
    return [...this.records]
  }
}

/** Dependencies and deployment policy for ExtensionInstaller. */
export interface ExtensionInstallerOptions {
  store: ArtifactStore
  desiredPath: string
  lockPath: string
  framework: FrameworkCompatibility
  /**
   * Project root. Artifact URIs recorded in the lock are stored relative to it so
   * the lock stays portable across machines and checkouts.
   */
  root?: string
  /** Optional in-process activation manager; active records block uninstall. */
  activation?: ActivationManager
  operations?: OperationLog
  /** @deprecated Configure ArtifactStore allowUnsigned/trustRoots instead. */
  allowUnsigned?: boolean
}

/** Result of acquiring and committing one artifact. */
export interface InstallResult {
  artifact: InstalledArtifact
  operationId: string
}

/**
 * Extension lifecycle coordinator. Installation is separated from activation;
 * no HTTP request executes this manager in production. Git/npm acquisition is
 * pinned and controlled; archives are validated before entering the store.
 */
export class ExtensionInstaller {
  private readonly operations: OperationLog
  constructor(private readonly options: ExtensionInstallerOptions) {
    this.operations = options.operations ?? new OperationLog()
  }

  /** Expose the operation log for diagnostics/CLI output. */
  get operationLog(): OperationLog {
    return this.operations
  }

  /** Validate and commit a local directory without enabling it. */
  async installDirectory(
    directory: string,
    source: ArtifactSource & { signature?: ArtifactSignature; expectedDigest?: string } = {
      type: 'local',
      uri: directory
    }
  ): Promise<InstallResult> {
    const validation = await validateExtensionDirectory(directory)
    if (!validation.valid) {
      this.operations.add({
        type: 'VERIFY',
        extensionId: validation.manifest?.id ?? 'unknown',
        success: false,
        code: 'VALIDATION_FAILED',
        message: validation.issues.map((issue) => issue.message).join('; ')
      })
      throw new Error(`Extension validation failed: ${validation.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message).join('; ')}`)
    }
    const staging = await this.options.store.stageDirectory(directory)
    try {
      const artifact = await this.options.store.commit(staging, validation.manifest, {
        expectedDigest: source.expectedDigest,
        signature: source.signature,
        source: {
          type: source.type,
          uri: source.uri,
          ...(source.commit ? { commit: source.commit } : {}),
          ...(source.integrity ? { integrity: source.integrity } : {})
        }
      })
      const operation = this.operations.add({
        type: 'INSTALL',
        extensionId: artifact.id,
        version: artifact.version,
        digest: artifact.digest,
        success: true,
        message: `installed from ${source.type}`
      })
      return { artifact, operationId: operation.operationId }
    } catch (error) {
      this.operations.add({
        type: 'INSTALL',
        extensionId: validation.manifest.id,
        version: validation.manifest.version,
        success: false,
        code: 'INSTALL_FAILED',
        message: (error as Error).message
      })
      throw error
    }
  }

  /** Safely extract and install a ZIP/TGZ artifact. */
  async installArchive(
    path: string,
    signature?: ArtifactSignature,
    source?: ArtifactSource
  ): Promise<InstallResult> {
    const staging = await this.options.store.stage()
    try {
      const root = await extractArchive(path, staging)
      return await this.installDirectory(root, {
        type: source?.type ?? (/\.zip$/i.test(path) ? 'zip' : 'tgz'),
        uri: source?.uri ?? path,
        ...(source?.commit ? { commit: source.commit } : {}),
        ...(source?.integrity ? { integrity: source.integrity } : {}),
        signature
      })
    } finally {
      const { rm } = await import('node:fs/promises')
      await rm(staging, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  /** Fetch a pinned Git commit and install its package tree. */
  async installGit(
    url: string,
    ref: string,
    options: { allowedHosts?: ReadonlyArray<string> } = {}
  ): Promise<InstallResult> {
    const fetched = await fetchGitSource(url, ref, { allowedHosts: options.allowedHosts })
    try {
      return await this.installDirectory(fetched.directory, { type: 'git', uri: url, commit: fetched.commit })
    } finally {
      await fetched.cleanup()
    }
  }

  /** Pack an npm spec with lifecycle scripts disabled, then install it. */
  async installNpm(
    spec: string,
    options: { registry?: string } = {}
  ): Promise<InstallResult> {
    const staging = await this.options.store.stage()
    try {
      const { archive } = await fetchNpmSource(spec, staging, { registry: options.registry })
      return await this.installArchive(archive, undefined, { type: 'npm', uri: spec })
    } finally {
      const { rm } = await import('node:fs/promises')
      await rm(staging, { recursive: true, force: true }).catch(() => undefined)
    }
  }

  /** List installed artifacts. */
  async list(): Promise<InstalledArtifact[]> {
    return this.options.store.list()
  }

  /** Load the current desired state. */
  async desired(): Promise<DesiredExtensions> {
    return loadDesiredState(this.options.desiredPath)
  }

  /** Load the current deployment lock. */
  async lock(): Promise<ExtensionLock> {
    return loadLock(this.options.lockPath)
  }

  /** Select an installed version and update desired target flags. */
  async enable(input: { id: string; version?: string; targets?: Partial<Record<Realm, boolean>> }): Promise<DesiredExtensions> {
    const artifacts = await this.options.store.list(input.id)
    if (artifacts.length === 0) throw new Error(`Extension ${input.id} is not installed`)
    const artifact = input.version
      ? artifacts.find((entry) => entry.version === input.version)
      : artifacts.sort((a, b) => semver.rcompare(a.version, b.version))[0]
    if (!artifact) throw new Error(`Extension ${input.id}@${input.version ?? 'latest'} is not installed`)
    const desired = await loadDesiredState(this.options.desiredPath)
    const targets = input.targets ?? { [this.options.framework.target]: true }
    const next = setDesired(desired, input.id, { version: artifact.version, targets })
    await saveDesiredState(this.options.desiredPath, next)
    this.operations.add({ type: 'ENABLE', extensionId: input.id, version: artifact.version, success: true })
    return next
  }

  /** Disable one target after checking required reverse dependencies. */
  async disable(id: string, target: Realm = this.options.framework.target): Promise<DesiredExtensions> {
    const desired = await loadDesiredState(this.options.desiredPath)
    const artifacts = await this.options.store.list()
    const dependents = reverseDependencies(desired, artifacts, id, target)
    if (dependents.length > 0) {
      throw new Error(`Cannot disable ${id}: required by ${dependents.join(', ')}`)
    }
    const next = setDesiredTarget(desired, id, target, false)
    await saveDesiredState(this.options.desiredPath, next)
    this.operations.add({ type: 'DISABLE', extensionId: id, success: true })
    return next
  }

  /** Compute a side-effect-free deployment plan. */
  async plan(): Promise<ExtensionPlan> {
    const [desired, lock, artifacts] = await Promise.all([
      loadDesiredState(this.options.desiredPath),
      loadLock(this.options.lockPath),
      this.options.store.list()
    ])
    return createPlan({
      desired,
      artifacts,
      lock,
      framework: this.options.framework,
      ...(this.options.root !== undefined ? { root: this.options.root } : {})
    })
  }

  /**
   * Apply a previously reviewed plan. Revalidates the plan and all artifact
   * digests before writing the lock. Runtime activation is a separate step.
   */
  async apply(plan: ExtensionPlan): Promise<{ revision: string; actions: number }> {
    validatePlan(plan)
    if (plan.target !== this.options.framework.target) throw new Error('Plan target does not match the application target')
    if (plan.nextLock.revision !== plan.revision) throw new Error('Plan revision does not match its next lock')
    const [desired, currentLock, artifacts] = await Promise.all([
      loadDesiredState(this.options.desiredPath),
      loadLock(this.options.lockPath),
      this.options.store.list()
    ])
    // Recompute the lock from current desired state and installed artifacts.
    // The reviewed plan is an input, not an authority to write arbitrary lock
    // entries or digests.
    const expected = createPlan({
      desired,
      artifacts,
      lock: currentLock,
      framework: this.options.framework,
      ...(this.options.root !== undefined ? { root: this.options.root } : {})
    })
    if (JSON.stringify(plan.nextLock) !== JSON.stringify(expected.nextLock)) {
      throw new Error('Plan lock does not match the current desired state and installed artifacts')
    }
    for (const action of plan.actions) {
      if (!['INSTALL', 'UPGRADE', 'REPLACE', 'ENABLE'].includes(action.type)) continue
      const artifact = artifacts.find((entry) => entry.id === action.id && entry.version === action.toVersion)
      if (!artifact) throw new Error(`Artifact missing for ${action.id}@${action.toVersion}`)
      if (action.digest && artifact.digest !== action.digest) {
        throw new Error(`Artifact digest changed for ${action.id} since the plan was created`)
      }
    }
    await saveLock(this.options.lockPath, plan.nextLock)
    const operation = this.operations.add({
      type: 'APPLY',
      extensionId: '*',
      success: true,
      message: `${plan.actions.length} actions applied`
    })
    void operation
    return { revision: plan.revision, actions: plan.actions.length }
  }

  /** Remove an artifact and state entries while preserving business data. */
  async uninstall(id: string, version: string, digest?: string): Promise<void> {
    const [desired, lock] = await Promise.all([loadDesiredState(this.options.desiredPath), loadLock(this.options.lockPath)])
    const artifacts = await this.options.store.list()
    for (const target of ['admin', 'portal', 'standalone'] as Realm[]) {
      const dependents = reverseDependencies(desired, artifacts, id, target)
      if (dependents.length > 0) throw new Error(`Cannot uninstall ${id}: required by ${dependents.join(', ')}`)
    }
    const enabledTargets = Object.entries(desired.extensions[id]?.targets ?? {})
      .filter(([, enabled]) => enabled === true)
      .map(([target]) => target)
    if (enabledTargets.length > 0) {
      throw new Error(`Cannot uninstall ${id}: still enabled for ${enabledTargets.join(', ')}`)
    }
    const activation = this.options.activation?.get(id)
    if (activation && ['PENDING', 'STARTING', 'ACTIVE', 'DRAINING'].includes(activation.state)) {
      throw new Error(`Cannot uninstall ${id}: activation state is ${activation.state}`)
    }
    const artifact = await this.options.store.find(id, version, digest)
    if (!artifact) throw new Error(`Artifact ${id}@${version} is not installed`)
    await this.options.store.remove(id, version, artifact.digest)
    const nextLock = buildLock(lock.extensions.filter((entry: ExtensionLock['extensions'][number]) => !(entry.id === id && entry.version === version)))
    await saveLock(this.options.lockPath, nextLock)
    await saveDesiredState(this.options.desiredPath, removeDesired(desired, id))
    this.operations.add({ type: 'REMOVE', extensionId: id, version, digest: artifact.digest, success: true })
    // Business data is intentionally preserved; a separate high-privilege purge
    // operation is required to remove tables or tenant data.
  }

  /** Resolve the current desired graph (also validates compatibility). */
  async resolve(): Promise<ReturnType<typeof resolveExtensions>> {
    const [desired, artifacts] = await Promise.all([loadDesiredState(this.options.desiredPath), this.options.store.list()])
    return resolveExtensions(desired, artifacts, this.options.framework)
  }

  /** Read an installed manifest for CLI inspection. */
  async inspect(id: string, version?: string): Promise<InstalledArtifact | undefined> {
    const artifacts = await this.options.store.list(id)
    return version ? artifacts.find((entry) => entry.version === version) : artifacts.sort((a, b) => semver.rcompare(a.version, b.version))[0]
  }

  /** Load local manifest without installing (validate command). */
  async validate(directory: string): Promise<{ manifest: ExtensionManifest; issues: Awaited<ReturnType<typeof validateExtensionDirectory>>['issues']; valid: boolean }> {
    return validateExtensionDirectory(directory)
  }
}

export { existsSync, readFile, resolve }
