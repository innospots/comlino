/**
 * Deployment activation state machine.
 *
 * Activation is separate from installation and desired/lock state. A manager tracks
 * DISABLED -> PENDING -> STARTING -> ACTIVE -> DRAINING for one application target,
 * persists transitions when a store is supplied, and never hot-loads code.
 */
import type { Realm } from '@comlino/base'

/** Runtime activation states for one target extension. */
export type ActivationState = 'DISABLED' | 'PENDING' | 'STARTING' | 'ACTIVE' | 'DRAINING' | 'FAILED'

/** Persisted activation record for one application/target extension. */
export interface ActivationRecord {
  id: string
  applicationId: string
  target: Realm
  version?: string
  state: ActivationState
  revision?: string
  error?: string
  updatedAt: Date
}

/** External effects invoked by the activation state machine. */
export interface ActivationHooks {
  /** Mount components; resolve only when the extension is ready. */
  mount?: (input: { id: string; version: string }) => Promise<void>
  /** Stop accepting work, cancel tasks/streams, dispose resources. */
  unmount?: (input: { id: string; version: string }) => Promise<void>
  /** Readiness check after mount; default is true. */
  readiness?: (input: { id: string; version: string }) => Promise<boolean>
}

/** Persistence port for activation records. */
export interface ActivationStore {
  load(): Promise<ActivationRecord[]>
  save(records: ReadonlyArray<ActivationRecord>): Promise<void>
}

/** Cross-process lease for activation transitions. */
export interface ActivationLease {
  acquire(key: string, ttlMs: number): Promise<boolean>
  release(key: string): Promise<void>
}

/** Development/test activation store; production can use a database/health store. */
export class InMemoryActivationStore implements ActivationStore {
  private records: ActivationRecord[] = []
  /** Load persisted records for the in-memory store. */
  async load(): Promise<ActivationRecord[]> {
    return structuredClone(this.records)
  }
  /** Replace the in-memory record set. */
  async save(records: ReadonlyArray<ActivationRecord>): Promise<void> {
    this.records = structuredClone([...records])
  }
}

/**
 * Per-target deployment activation state machine. Transitions are recorded
 * before/after external effects so a restart can reconcile. It does not
 * implement online code hot-loading; activation builds a new instance.
 */
export class ActivationManager {
  private readonly records = new Map<string, ActivationRecord>()

  constructor(
    private readonly options: {
      applicationId: string
      target: Realm
      store?: ActivationStore
      hooks?: ActivationHooks
      lease?: ActivationLease
      leaseTtlMs?: number
      drainTimeoutMs?: number
    }
  ) {}

  /** Load persisted records for this application and target only. */
  async load(): Promise<void> {
    const records = (await this.options.store?.load()) ?? []
    for (const record of records) {
      if (record.applicationId !== this.options.applicationId) continue
      if (record.target !== this.options.target) continue
      this.records.set(record.id, record)
    }
  }

  /** Read one extension record in memory. */
  get(id: string): ActivationRecord | undefined {
    return this.records.get(id)
  }

  /** List this application/target's records in id order. */
  list(): ActivationRecord[] {
    return [...this.records.values()].sort((a, b) => a.id.localeCompare(b.id))
  }

  /** Activate one extension after its required dependencies are ACTIVE. */
  async activate(input: { id: string; version: string; dependencies: ReadonlyArray<string> }): Promise<ActivationRecord> {
    return this.withLease(`activate:${input.id}`, () => this.activateInner(input))
  }

  private async activateInner(input: { id: string; version: string; dependencies: ReadonlyArray<string> }): Promise<ActivationRecord> {
    for (const dependency of input.dependencies) {
      const record = this.records.get(dependency)
      if (!record || record.state !== 'ACTIVE') {
        throw new Error(`Cannot activate ${input.id}: required dependency ${dependency} is not active`)
      }
    }
    const existing = this.records.get(input.id)
    if (existing?.state === 'ACTIVE' && existing.version === input.version) return existing
    if (
      existing &&
      existing.version &&
      existing.version !== input.version &&
      ['PENDING', 'STARTING', 'ACTIVE', 'DRAINING'].includes(existing.state)
    ) {
      throw new Error(
        `Cannot activate ${input.id}@${input.version}: ${existing.version} is ${existing.state}; deactivate it first`
      )
    }
    this.set(input.id, {
      state: 'PENDING',
      version: input.version,
      error: undefined
    })
    await this.persist()
    try {
      this.set(input.id, { state: 'STARTING' })
      await this.persist()
      await this.options.hooks?.mount?.({ id: input.id, version: input.version })
      const ready = (await this.options.hooks?.readiness?.({ id: input.id, version: input.version })) ?? true
      if (!ready) throw new Error('Readiness check failed')
      const active = this.set(input.id, { state: 'ACTIVE' })
      await this.persist()
      return active
    } catch (error) {
      await this.options.hooks?.unmount?.({ id: input.id, version: input.version }).catch(() => undefined)
      const failed = this.set(input.id, { state: 'FAILED', error: (error as Error).message })
      await this.persist()
      return failed
    }
  }

  /** Disable a target extension; active dependents block unless cascade. */
  async deactivate(id: string, options: { cascade?: boolean; dependents?: ReadonlyArray<string> } = {}): Promise<void> {
    return this.withLease(`deactivate:${id}`, () => this.deactivateInner(id, options))
  }

  private async deactivateInner(
    id: string,
    options: { cascade?: boolean; dependents?: ReadonlyArray<string> } = {}
  ): Promise<void> {
    const record = this.records.get(id)
    if (!record || record.state === 'DISABLED') return
    const dependents = (options.dependents ?? []).filter((dependent) => this.records.get(dependent)?.state === 'ACTIVE')
    if (dependents.length > 0) {
      if (!options.cascade) throw new Error(`Cannot disable ${id}: active dependents ${dependents.join(', ')}`)
      for (const dependent of dependents) await this.deactivate(dependent, { cascade: true })
    }
    this.set(id, { state: 'DRAINING', error: undefined })
    await this.persist()
    try {
      await withTimeout(
        this.options.hooks?.unmount?.({ id, version: record.version ?? '0.0.0' }) ?? Promise.resolve(),
        this.options.drainTimeoutMs ?? 10_000,
        `Draining ${id} timed out`
      )
      this.set(id, { state: 'DISABLED', error: undefined })
      await this.persist()
    } catch (error) {
      // A timeout means the resource may still be draining in the background.
      // Keep DRAINING so a caller can retry instead of pretending the extension
      // is safely disabled.
      if (error instanceof ActivationDrainTimeoutError) {
        this.set(id, { state: 'DRAINING', error: error.message })
        await this.persist()
      } else {
        this.set(id, { state: 'FAILED', error: (error as Error).message })
        await this.persist()
      }
      throw error
    }
  }

  /** Reconcile persisted records with desired state after restart. */
  async reconcile(desired: ReadonlyArray<{ id: string; version: string; enabled: boolean }>): Promise<void> {
    const desiredById = new Map(desired.map((entry) => [entry.id, entry]))
    for (const entry of desired) {
      const record = this.records.get(entry.id)
      if (!entry.enabled && record && record.state !== 'DISABLED') {
        this.set(entry.id, { state: 'DISABLED' })
      } else if (!entry.enabled && !record) {
        this.set(entry.id, { state: 'DISABLED', version: entry.version })
      } else if (entry.enabled && (!record || record.state === 'FAILED' || record.version !== entry.version)) {
        this.set(entry.id, { state: 'PENDING', version: entry.version })
      }
    }
    for (const [id, record] of this.records) {
      if (!desiredById.has(id) && record.state !== 'DISABLED') this.set(id, { state: 'DISABLED' })
    }
    await this.persist()
  }

  private async withLease<T>(operation: string, fn: () => Promise<T>): Promise<T> {
    if (!this.options.lease) return fn()
    const key = `${this.options.applicationId}:${this.options.target}:${operation}`
    const acquired = await this.options.lease.acquire(key, this.options.leaseTtlMs ?? 60_000)
    if (!acquired) throw new Error(`Activation lease is held: ${operation}`)
    try {
      return await fn()
    } finally {
      await this.options.lease.release(key)
    }
  }

  private set(id: string, patch: Partial<ActivationRecord>): ActivationRecord {
    const previous = this.records.get(id)
    const record: ActivationRecord = {
      id,
      applicationId: this.options.applicationId,
      target: this.options.target,
      state: previous?.state ?? 'DISABLED',
      version: previous?.version,
      ...patch,
      updatedAt: new Date()
    }
    this.records.set(id, record)
    return record
  }

  private async persist(): Promise<void> {
    if (this.options.store) await this.options.store.save(this.list())
  }
}

class ActivationDrainTimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ActivationDrainTimeoutError'
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ActivationDrainTimeoutError(message)), timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}
