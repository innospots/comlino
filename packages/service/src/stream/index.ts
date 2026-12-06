/**
 * Server-Sent Events helpers.
 *
 * SseChannel provides an async event queue; the HTTP adapter owns headers, heartbeat
 * and disconnect cancellation. acceptLastEventId() validates a client cursor; replay
 * storage is a handler concern.
 */
/** One Server-Sent Event payload. */
export interface SseEvent {
  id?: string
  event?: string
  data: unknown
  retry?: number
}

/** Format a single server-sent event; JSON payloads stay multi-line safe. */
export function formatSseEvent(event: SseEvent): string {
  const lines: string[] = []
  const clean = (value: string) => value.replace(/[\r\n]/g, '')
  if (event.id) lines.push(`id: ${clean(event.id)}`)
  if (event.event) lines.push(`event: ${clean(event.event)}`)
  if (event.retry !== undefined && Number.isFinite(event.retry)) {
    lines.push(`retry: ${Math.max(0, Math.trunc(event.retry))}`)
  }
  const serialized = typeof event.data === 'string' ? event.data : JSON.stringify(event.data)
  const payload = serialized ?? ''
  for (const line of payload.split(/\r?\n/)) lines.push(`data: ${line}`)
  return `${lines.join('\n')}\n\n`
}

/**
 * Async SSE channel. The HTTP adapter owns the response and heartbeat; the
 * handler pushes events and closes on completion. Disconnect cancels work via
 * the request AbortSignal.
 */
export class SseChannel implements AsyncIterable<SseEvent> {
  private readonly queue: SseEvent[] = []
  private readonly waiters: Array<(result: IteratorResult<SseEvent>) => void> = []
  private closed = false
  private lastEventId: string | undefined

  /** Whether the producer has closed the channel. */
  get isClosed(): boolean {
    return this.closed
  }

  /** Last emitted event id, useful for replay bookkeeping. */
  get lastId(): string | undefined {
    return this.lastEventId
  }

  /** Enqueue an event; assigns a timestamp/random id when omitted. */
  push(event: Omit<SseEvent, 'id'> & { id?: string }): void {
    if (this.closed) return
    const next: SseEvent = { ...event, id: event.id ?? this.nextId() }
    this.lastEventId = next.id
    const waiter = this.waiters.shift()
    if (waiter) waiter({ value: next, done: false })
    else this.queue.push(next)
  }

  /** Close the channel and resolve pending iterators. */
  close(): void {
    if (this.closed) return
    this.closed = true
    for (const waiter of this.waiters.splice(0)) waiter({ value: undefined, done: true })
  }

  [Symbol.asyncIterator](): AsyncIterator<SseEvent> {
    return {
      next: () => {
        const queued = this.queue.shift()
        if (queued) return Promise.resolve({ value: queued, done: false })
        if (this.closed) return Promise.resolve({ value: undefined, done: true })
        return new Promise((resolve) => this.waiters.push(resolve))
      },
      return: () => {
        this.close()
        return Promise.resolve({ value: undefined, done: true })
      }
    }
  }

  private nextId(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

/** Replay policy helper: reject Last-Event-ID outside the configured window. */
export function acceptLastEventId(value: string | undefined, maxAgeMs: number, now = Date.now()): string | undefined {
  if (!value) return undefined
  const [timestamp] = value.split('-')
  const parsed = Number.parseInt(timestamp ?? '', 36)
  if (!Number.isFinite(parsed) || now - parsed > maxAgeMs) return undefined
  return value
}
