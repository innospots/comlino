/**
 * In-process domain-event facade and reliable outbox port.
 *
 * Cordis remains the component/event runtime; this module provides typed domain
 * events, ownership and deterministic drain. Cross-process delivery requires an
 * outbox implementation backed by the same database.
 */
import type { DomainEvent, EventHandler } from '@comlino/base'

/** Typed in-process event facade; not a cross-process message bus. */
export interface EventBus {
  publish<T>(event: DomainEvent<T>): Promise<void>
  subscribe<T>(type: string, handler: EventHandler<T>, owner?: string): () => void
  once<T>(type: string, handler: EventHandler<T>): () => void
  listenerCount(type: string): number
  drain(): Promise<void>
}

interface RegisteredListener {
  id: string
  type: string
  handler: EventHandler
  owner: string
  once: boolean
}

/**
 * Thin domain-event facade over Cordis events. Cordis remains the single
 * in-process event mechanism; this class adds typed events, ownership and
 * deterministic drain for shutdown. It is not a cross-process message bus.
 */
export class CordisEventBus implements EventBus {
  private readonly listeners = new Map<string, RegisteredListener[]>()
  private readonly pending = new Set<Promise<void>>()
  private sequence = 0

  publish<T>(event: DomainEvent<T>): Promise<void> {
    const handlers = [...(this.listeners.get(event.type) ?? []), ...(this.listeners.get('*') ?? [])]
    const tasks = handlers.map(async (listener) => {
      try {
        await listener.handler(event)
      } finally {
        if (listener.once) this.remove(event.type, listener.id)
      }
    })
    // Run all listeners, but surface the first handler failure to the
    // publisher. Swallowing every error would make audit/outbox consumers
    // believe an event was delivered when it was not.
    const combined = Promise.all(tasks).then(() => undefined)
    this.pending.add(combined)
    void combined.catch(() => undefined).finally(() => this.pending.delete(combined))
    return combined
  }

  subscribe<T>(type: string, handler: EventHandler<T>, owner = 'anonymous'): () => void {
    const listener: RegisteredListener = {
      id: `listener-${++this.sequence}`,
      type,
      handler: handler as EventHandler,
      owner,
      once: false
    }
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
    return () => this.remove(type, listener.id)
  }

  once<T>(type: string, handler: EventHandler<T>): () => void {
    const listener: RegisteredListener = {
      id: `listener-${++this.sequence}`,
      type,
      handler: handler as EventHandler,
      owner: 'anonymous',
      once: true
    }
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
    return () => this.remove(type, listener.id)
  }

  listenerCount(type: string): number {
    return (this.listeners.get(type)?.length ?? 0) + (type === '*' ? 0 : this.listeners.get('*')?.length ?? 0)
  }

  /** Remove every listener owned by a component (used on component disposal). */
  removeOwner(owner: string): number {
    let removed = 0
    for (const [type, list] of this.listeners) {
      const remaining = list.filter((listener) => listener.owner !== owner)
      removed += list.length - remaining.length
      if (remaining.length === 0) this.listeners.delete(type)
      else this.listeners.set(type, remaining)
    }
    return removed
  }

  async drain(): Promise<void> {
    while (this.pending.size > 0) await Promise.allSettled([...this.pending])
  }

  clear(): void {
    this.listeners.clear()
  }

  private remove(type: string, id: string): void {
    const list = this.listeners.get(type)
    if (!list) return
    const remaining = list.filter((listener) => listener.id !== id)
    if (remaining.length === 0) this.listeners.delete(type)
    else this.listeners.set(type, remaining)
  }
}

/** Reliable event outbox port; Console/DB adapters implement persistence. */
export interface OutboxStore {
  append(event: DomainEvent): Promise<void>
  claim(limit: number, now: Date): Promise<Array<{ event: DomainEvent; attempts: number }>>
  markDelivered(eventId: string): Promise<void>
  markFailed(eventId: string, error: string, nextAttemptAt: Date): Promise<void>
}

/** In-memory outbox for tests and single-process development. */
export class InMemoryOutbox implements OutboxStore {
  private readonly entries = new Map<string, { event: DomainEvent; attempts: number; nextAttemptAt: Date; delivered: boolean }>()
  async append(event: DomainEvent): Promise<void> {
    if (this.entries.has(event.id)) return
    this.entries.set(event.id, { event: structuredClone(event), attempts: 0, nextAttemptAt: new Date(0), delivered: false })
  }
  async claim(limit: number, now: Date): Promise<Array<{ event: DomainEvent; attempts: number }>> {
    return [...this.entries.values()]
      .filter((entry) => !entry.delivered && entry.nextAttemptAt <= now)
      .slice(0, limit)
      .map((entry) => ({ event: structuredClone(entry.event), attempts: entry.attempts }))
  }
  async markDelivered(eventId: string): Promise<void> {
    const entry = this.entries.get(eventId)
    if (entry) entry.delivered = true
  }
  async markFailed(eventId: string, _error: string, nextAttemptAt: Date): Promise<void> {
    const entry = this.entries.get(eventId)
    if (!entry) return
    entry.attempts++
    entry.nextAttemptAt = nextAttemptAt
  }
  get pendingCount(): number {
    return [...this.entries.values()].filter((entry) => !entry.delivered).length
  }
}
