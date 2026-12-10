import type { Principal } from './identity.js'
import type { Scope } from './scope.js'
import type { Predicate } from './context.js'

/** In-process domain event. Cross-process reliability requires an outbox. */
export interface DomainEvent<T = unknown> {
  readonly id: string
  readonly type: string
  readonly version: number
  readonly occurredAt: Date
  readonly applicationId: string
  readonly scope: Scope
  readonly actor: Principal
  readonly correlationId: string
  readonly payload: T
}

/** 持久化事件及其重试状态，供 outbox 投递器使用。 */
export interface OutboxEntry {
  readonly eventId: string
  readonly type: string
  readonly version: number
  readonly payload: unknown
  readonly occurredAt: Date
  readonly attempts: number
  readonly nextAttemptAt: Date
}

/** 处理单个领域事件的同步或异步函数。 */
export type EventHandler<T = unknown> = (event: DomainEvent<T>) => void | Promise<void>

/** 事件类型与处理函数之间的订阅关系。 */
export interface EventSubscription {
  readonly id: string
  readonly eventType: string
  readonly handler: EventHandler
}

/** Audit event contract shared by Core port and Console persistence. */
export interface AuditEvent {
  readonly eventId: string
  readonly applicationId: string
  readonly realm: string
  readonly actor: Principal
  readonly action: string
  readonly resource: string
  readonly targetId?: string
  readonly scope: Scope
  readonly resultCode: string
  readonly success: boolean
  readonly requestId?: string
  readonly traceId?: string
  readonly correlationId?: string
  readonly durationMs?: number
  readonly policyVersion?: string
  readonly detail?: Readonly<Record<string, unknown>>
  readonly occurredAt: Date
  readonly scopeKey: string
  /** Additional predicate used by repositories to enforce audit visibility. */
  readonly rowPredicate?: Predicate
}
