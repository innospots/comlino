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
  handler: (context: { executionId: string; signal: AbortSignal; runAt: Date }) => Promise<void> | void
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
  private readonly jobs = new Map<string, { definition: ScheduleDefinition; timer?: Cron; running: boolean; lastError?: string }>()
  private readonly active = new Set<AbortController>()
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
    const record: { definition: ScheduleDefinition; timer?: Cron; running: boolean; lastError?: string } = {
      definition,
      running: false
    }
    this.jobs.set(definition.id, record)
    const run = () => void this.run(definition)
    if (definition.cron) {
      record.timer = new Cron(definition.cron, { timezone: definition.timezone, protect: true }, run)
    } else {
      record.timer = new Cron(`*/${Math.max(1, Math.round(definition.everyMs! / 1000))} * * * * *`, { timezone: definition.timezone }, run)
      // Croner has second precision; short intervals use a native timer.
      if (definition.everyMs! < 1000) {
        record.timer.stop()
        const timer = setInterval(run, definition.everyMs!)
        timer.unref?.()
        record.timer = undefined
        ;(record as unknown as { interval: NodeJS.Timeout }).interval = timer
      }
    }
    if (definition.runOnStart) void this.run(definition)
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
    const interval = (record as unknown as { interval?: NodeJS.Timeout }).interval
    if (interval) clearInterval(interval)
    this.jobs.delete(id)
    return true
  }

  list(): ScheduledJob[] {
    return [...this.jobs.entries()].map(([id, record]) => ({
      definition: record.definition,
      nextRun: record.timer?.nextRun() ?? null,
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
    if (this.leases) {
      const acquired = await this.leases.acquire(definition.id, definition.timeoutMs ?? 60_000)
      if (!acquired) return
    }
    record.running = true
    const controller = new AbortController()
    this.active.add(controller)
    const executionId = `${definition.id}:${Date.now()}:${Math.random().toString(16).slice(2)}`
    const timeout = definition.timeoutMs
      ? setTimeout(() => controller.abort(new Error('Schedule execution timed out')), definition.timeoutMs)
      : undefined
    timeout?.unref?.()
    try {
      await definition.handler({ executionId, signal: controller.signal, runAt: new Date() })
      record.lastError = undefined
    } catch (error) {
      record.lastError = (error as Error).message
    } finally {
      if (timeout) clearTimeout(timeout)
      this.active.delete(controller)
      record.running = false
      if (this.leases) await this.leases.release(definition.id)
    }
  }

  /** Stop all schedules and cancel active runs, waiting for them to settle. */
  async stop(): Promise<void> {
    this.stopped = true
    for (const id of [...this.jobs.keys()]) this.cancel(id)
    for (const controller of this.active) controller.abort(new Error('Scheduler stopped'))
    // Bounded wait is the caller's responsibility via Promise.race.
    await Promise.allSettled(
      [...this.active].map(
        (controller) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 5000)
            timer.unref?.()
            controller.signal.addEventListener('abort', () => {
              clearTimeout(timer)
              resolve()
            })
          })
      )
    )
    this.active.clear()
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
