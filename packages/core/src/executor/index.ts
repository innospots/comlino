/**
 * Bounded-concurrency executor with cancellation, retry and progress.
 *
 * This is not a workflow engine: no persistence, leases or distributed scheduling.
 */
export interface ExecutorOptions {
  concurrency?: number
  /** Cooperative cancellation; workers receive the signal. */
  signal?: AbortSignal
  /** Maximum attempts per item (including the first). Only for idempotent work. */
  retries?: number
  retryDelayMs?: number
  /** Called after each item settles. */
  onProgress?: (progress: { completed: number; total: number; failed: number }) => void
}

/** Settled result for each executor item. */
export interface ExecutorResult<T, R> {
  results: Array<{ item: T; index: number; value?: R; error?: Error }>
  succeeded: number
  failed: number
  aborted: boolean
}

/**
 * Bounded-concurrency executor with cancellation and optional retries. It is
 * deliberately not a workflow engine: no persistence, no distributed leases.
 */
export class Executor {
  constructor(private readonly options: ExecutorOptions = {}) {}

  async run<T, R>(
    items: ReadonlyArray<T>,
    worker: (item: T, index: number, signal: AbortSignal) => Promise<R> | R
  ): Promise<ExecutorResult<T, R>> {
    const concurrency = Math.max(1, Math.min(this.options.concurrency ?? 4, 64))
    const results: ExecutorResult<T, R>['results'] = new Array(items.length)
    let cursor = 0
    let completed = 0
    let failed = 0
    const controller = new AbortController()
    const externalAbort = () => controller.abort(this.options.signal?.reason)
    if (this.options.signal?.aborted) controller.abort(this.options.signal.reason)
    this.options.signal?.addEventListener('abort', externalAbort, { once: true })
    const retries = Math.max(0, this.options.retries ?? 0)

    const runner = async (): Promise<void> => {
      while (!controller.signal.aborted) {
        const index = cursor++
        if (index >= items.length) return
        const item = items[index]!
        let lastError: Error | undefined
        for (let attempt = 0; attempt <= retries; attempt++) {
          if (controller.signal.aborted) break
          try {
            const value = await worker(item, index, controller.signal)
            results[index] = { item, index, value }
            lastError = undefined
            break
          } catch (error) {
            lastError = error as Error
            if (attempt < retries) {
              const delay = this.options.retryDelayMs ?? 100
              await sleep(delay * 2 ** attempt, controller.signal)
            }
          }
        }
        if (lastError) {
          results[index] = { item, index, error: lastError }
          failed++
        }
        completed++
        this.options.onProgress?.({ completed, total: items.length, failed })
      }
    }

    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runner()))
    } finally {
      this.options.signal?.removeEventListener('abort', externalAbort)
    }
    // Fill cancelled slots with an explicit abort error.
    for (let index = 0; index < items.length; index++) {
      if (!results[index]) {
        results[index] = { item: items[index]!, index, error: new Error('Execution aborted') }
        failed++
      }
    }
    return {
      results,
      succeeded: results.length - failed,
      failed,
      aborted: controller.signal.aborted
    }
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error('Execution aborted'))
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new Error('Execution aborted'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
