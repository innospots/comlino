import type { Principal, SessionRestriction } from './identity.js'
import type { Realm } from './identity.js'
import type { Scope, DataScope } from './scope.js'

/**
 * Per-request context. Built by the transport adapter from verified input;
 * never stored in a process-global mutable slot.
 */
export interface RequestContext {
  readonly applicationId: string
  readonly realm: Realm
  readonly requestId: string
  readonly traceId: string
  readonly principal: Principal
  readonly scope: Scope
  /** 当前数据域；没选时为 level='none'。工厂函数始终填充。 */
  readonly dataScope?: DataScope
  readonly locale: string
  readonly timezone: string
  /** Restrictions resolved from the authenticated session; absent when unrestricted. */
  readonly sessionRestrictions?: ReadonlyArray<SessionRestriction>
  readonly ip?: string
  readonly userAgent?: string
}

/** Background execution context: jobs never inherit an ambiguous request. */
export interface ExecutionContext extends Omit<RequestContext, 'ip' | 'userAgent'> {
  readonly executionId: string
  readonly actor: Principal
  readonly deadline?: Date
  readonly signal?: AbortSignal
  readonly delegation?: {
    readonly actor: Principal
    readonly onBehalfOf: Principal
  }
}

/** 字段读取策略，分别表示省略、脱敏和原样读取。 */
export type FieldAccess = 'omit' | 'mask' | 'read'

/** Predicate AST used for mandatory data scope and grant row rules. */
export type Predicate =
  | {
      readonly field: string
      readonly op: 'eq' | 'in' | 'lt' | 'lte' | 'gt' | 'gte'
      readonly values: ReadonlyArray<string | number | boolean>
    }
  | {
      readonly op: 'and' | 'or'
      readonly children: ReadonlyArray<Predicate>
    }

/** Private brand; the authorization service is the only issuer. */
export const AUTHORIZATION_CONTEXT_BRAND: unique symbol = Symbol('comlino.authorizationContext')

/** 授权服务签发的请求上下文，携带资源、行过滤和字段访问规则。 */
export interface AuthorizationContext extends RequestContext {
  readonly [AUTHORIZATION_CONTEXT_BRAND]: true
  readonly resource: string
  readonly policyVersion: string
  /** Mandatory boundary AND resource rule AND grant rows. */
  readonly rowPredicate: Predicate
  readonly fields: Readonly<Record<string, FieldAccess>>
  readonly grantId?: string
  readonly dataPolicyId?: string
}

/** Runtime check; TypeScript branding alone is not a security boundary. */
export function isAuthorizationContext(value: unknown): value is AuthorizationContext {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as Record<PropertyKey, unknown>)[AUTHORIZATION_CONTEXT_BRAND] === true
  )
}
