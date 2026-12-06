/**
 * In-process scheduler with single-flight, timeout, cancellation and lease port.
 *
 * Cluster deployments must provide a lease so the same job is not executed on every
 * node; shutdown cancels and waits for active runs.
 */
import { Cron } from 'croner'
import { Service } from 'cordis'
import type { Context } from 'cordis'
import type { Principal, Scope } from '@comlino/base'

/** Cluster lease port preventing duplicate job execution. */
export interface SchedulerLease {
  /** Acquire a lease for one run; return false when another node owns it. */
  acquire(key: string, ttlMs: number): Promise<boolean>
  release(key: string): Promise<void>
}

/** Execution data passed to a scheduled handler. */
export interface ScheduledExecutionContext {
  executionId: string
  signal: AbortSignal
  runAt: Date
  /** The explicit identity declared on the schedule. */
  actor: Principal
  /** The explicit data scope declared on the schedule. */
  scope: Scope
  /** Absolute deadline when `timeoutMs` is configured. */
  deadline?: Date
}

/** A cron/interval job definition with actor/scope and cancellation. */
export interface ScheduleDefinition {
  /** Unique owner + id. */
  id: string
  /** Cron expression or fixed interval. Exactly one of `cron` / `everyMs`. */
  cron?: string
  everyMs?: number
  timezone?: string
  /** Run immediately after start. */
  runOnStart?: boolean
  /** Do not start a new run while the previous one is active (default true). */
  singleFlight?: boolean
  timeoutMs?: number
  /** Identity used for the execution context; never inherits a request. */
  actor: Principal
  scope: Scope
  handler: (context: ScheduledExecutionContext) => Promise<void> | void
}

/** Internal timer state for one schedule. */
interface JobRecord {
  definition: ScheduleDefinition
  timer?: Cron
  interval?: NodeJS.Timeout
  running: boolean
  nextRun?: Date
  lastError?: string
}

/** Diagnostic view of a scheduled job. */
export interface ScheduledJob {
  definition: ScheduleDefinition
  nextRun: Date | null
  running: boolean
  lastError?: string
}

/**
 * In-process scheduler. Cluster deployments must provide a lease implementation
 * so the same job is not executed on every node. Jobs are cancelled and awaited
 * during shutdown.
 */
export class SchedulerService extends Service {
  static provide = 'scheduler'
  private readonly jobs = new Map<string, JobRecord>()
  private readonly active = new Map<AbortController, Promise<void>>()
  private readonly leases?: SchedulerLease
  private stopped = false

  constructor(ctx: Context, options: { lease?: SchedulerLease } = {}) {
    super(ctx, 'scheduler')
    this.leases = options.lease
  }

  schedule(definition: ScheduleDefinition): void {
    if (this.stopped) throw new Error('Scheduler is stopped')
    if (!definition.id) throw new Error('Schedule id is required')
    if (this.jobs.has(definition.id)) throw new Error(`Duplicate schedule id: ${definition.id}`)
    if ((definition.cron === undefined) === (definition.everyMs === undefined)) {
      throw new Error('Exactly one of cron or everyMs is required')
    }
    if (definition.everyMs !== undefined && (!Number.isInteger(definition.everyMs) || definition.everyMs < 1)) {
      throw new Error('everyMs must be a positive integer')
    }
    if (definition.timeoutMs !== undefined && (!Number.isInteger(definition.timeoutMs) || definition.timeoutMs < 1)) {
      throw new Error('timeoutMs must be a positive integer')
    }

    const record: JobRecord = { definition, running: false }
    this.jobs.set(definition.id, record)
    try {
      const run = () => void this.run(definition)
      if (definition.cron) {
        record.timer = new Cron(definition.cron, { timezone: definition.timezone, protect: true }, run)
        record.nextRun = record.timer.nextRun() ?? undefined
      } else {
        // Native timers preserve the requested millisecond interval. Croner is
        // only used for cron expressions because cron has second precision.
        const everyMs = definition.everyMs!
        record.interval = setInterval(run, everyMs)
        record.interval.unref?.()
        record.nextRun = new Date(Date.now() + everyMs)
      }
      if (definition.runOnStart) void this.run(definition)
    } catch (error) {
      record.timer?.stop()
      if (record.interval) clearInterval(record.interval)
      this.jobs.delete(definition.id)
      throw error
    }
  }

  /** Execute a schedule immediately (subject to single-flight/lease). */
  async runNow(id: string): Promise<void> {
    const record = this.jobs.get(id)
    if (!record) throw new Error(`Unknown schedule: ${id}`)
    await this.run(record.definition)
  }

  cancel(id: string): boolean {
    const record = this.jobs.get(id)
    if (!record) return false
    record.timer?.stop()
    if (record.interval) clearInterval(record.interval)
    this.jobs.delete(id)
    return true
  }

  list(): ScheduledJob[] {
    return [...this.jobs.entries()].map(([id, record]) => ({
      definition: record.definition,
      nextRun: record.timer?.nextRun() ?? record.nextRun ?? null,
      running: record.running,
      lastError: record.lastError
    }))
  }

  get size(): number {
    return this.jobs.size
  }

  private async run(definition: ScheduleDefinition): Promise<void> {
    if (this.stopped) return
    const record = this.jobs.get(definition.id)
    if (!record) return
    if (definition.singleFlight !== false && record.running) return

    let leaseAcquired = false
    if (this.leases) {
      try {
        leaseAcquired = await this.leases.acquire(definition.id, definition.timeoutMs ?? 60_000)
      } catch (error) {
        record.lastError = (error as Error).message
        return
      }
      if (!leaseAcquired) return
    }

    record.running = true
    const controller = new AbortController()
    const runAt = new Date()
    const deadline = definition.timeoutMs ? new Date(runAt.getTime() + definition.timeoutMs) : undefined
    const executionId = `${definition.id}:${Date.now()}:${Math.random().toString(16).slice(2)}`
    let finish!: () => void
    const finished = new Promise<void>((resolve) => {
      finish = resolve
    })
    this.active.set(controller, finished)
    const timeout = definition.timeoutMs
      ? setTimeout(() => controller.abort(new Error('Schedule execution timed out')), definition.timeoutMs)
      : undefined
    timeout?.unref?.()
    try {
      await definition.handler({
        executionId,
        signal: controller.signal,
        runAt,
        actor: definition.actor,
        scope: definition.scope,
        deadline
      })
      record.lastError = undefined
    } catch (error) {
      record.lastError = (error as Error).message
    } finally {
      if (timeout) clearTimeout(timeout)
      this.active.delete(controller)
      record.running = false
      if (definition.everyMs !== undefined) record.nextRun = new Date(Date.now() + definition.everyMs)
      if (leaseAcquired && this.leases) {
        try {
          await this.leases.release(definition.id)
        } catch (error) {
          record.lastError = (error as Error).message
        }
      }
      finish()
    }
  }

  /**
   * Stop all schedules, abort active runs and wait for them to settle. A bounded
   * timeout prevents a non-cooperative handler from blocking process shutdown.
   */
  async stop(): Promise<void> {
    this.stopped = true
    for (const id of [...this.jobs.keys()]) this.cancel(id)
    for (const controller of this.active.keys()) controller.abort(new Error('Scheduler stopped'))
    try {
      await withTimeout(
        Promise.allSettled([...this.active.values()]),
        5_000,
        'Waiting for active scheduler runs timed out'
      )
    } catch {
      // Shutdown must continue even when a handler ignores cancellation.
    }
    this.active.clear()
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Simple in-memory lease for single-process development. */
export class MemorySchedulerLease implements SchedulerLease {
  private readonly leases = new Map<string, number>()
  async acquire(key: string, ttlMs: number): Promise<boolean> {
    const now = Date.now()
    const existing = this.leases.get(key)
    if (existing && existing > now) return false
    this.leases.set(key, now + ttlMs)
    return true
  }
  async release(key: string): Promise<void> {
    this.leases.delete(key)
  }
}
