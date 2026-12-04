/**
 * Explicit readiness checks and draining flag.
 *
 * A listening socket or successful import is not readiness. Critical failing checks
 * keep the application unready (fail closed).
 */
import { Service } from 'cordis'
import type { Context } from 'cordis'

/** One readiness check; critical failures keep the app unready. */
export interface ReadinessCheck {
  id: string
  critical: boolean
  check: () => boolean | Promise<boolean>
  detail?: string
}

/** Snapshot of all readiness checks and the draining flag. */
export interface ReadinessReport {
  ready: boolean
  live: boolean
  checks: Array<{ id: string; ready: boolean; critical: boolean; detail?: string }>
  checkedAt: Date
}

/**
 * Readiness is explicit: import success or a listening socket is not enough.
 * A critical failing check keeps the application unready (fail closed).
 */
export class ReadinessService extends Service {
  static provide = 'readiness'
  private readonly checks = new Map<string, ReadinessCheck>()
  private accepting = true

  constructor(ctx: Context) {
    super(ctx, 'readiness')
  }

  add(check: ReadinessCheck): () => void {
    if (this.checks.has(check.id)) throw new Error(`Duplicate readiness check: ${check.id}`)
    this.checks.set(check.id, check)
    return () => this.checks.delete(check.id)
  }

  /** Mark the process as draining; readiness immediately becomes false. */
  drain(): void {
    this.accepting = false
  }

  get isAccepting(): boolean {
    return this.accepting
  }

  async report(): Promise<ReadinessReport> {
    const entries = [...this.checks.values()]
    const results = await Promise.all(
      entries.map(async (check) => {
        try {
          const ready = await check.check()
          return { id: check.id, ready, critical: check.critical, detail: check.detail }
        } catch (error) {
          return {
            id: check.id,
            ready: false,
            critical: check.critical,
            detail: (error as Error).message
          }
        }
      })
    )
    return {
      ready: this.accepting && results.every((entry) => entry.ready || !entry.critical),
      live: true,
      checks: results,
      checkedAt: new Date()
    }
  }
}
