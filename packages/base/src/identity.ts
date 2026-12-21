/** Deployment target / identity domain. Admin and portal are isolated. */
export type Realm = 'admin' | 'portal' | 'standalone'

/** 主体类别，用于区分匿名用户、登录用户和服务身份。 */
export type PrincipalKind = 'anonymous' | 'user' | 'service' | 'system'

/**
 * A verified identity. The principal never carries roles or scopes: those are
 * resolved per request from the authorization service.
 */
export interface Principal {
  readonly id: string
  readonly kind: PrincipalKind
  readonly membershipId?: string
  readonly displayName?: string
  /** Identity domain that issued the principal, when applicable. */
  readonly realm?: Realm
  /** Service identity purpose for background tasks. */
  readonly purpose?: string
  /**
   * Maximum scope this credential may be authorized in, in `scopeKey` form.
   *
   * Carried by the token's issuance context, not chosen by the client: the
   * request scope is clamped to it before authorization. A Portal token issued
   * for `platform` therefore cannot be authorized at `system`.
   */
  readonly scopeKey?: string
}

/** 不可变的匿名主体，可在请求未认证时复用。 */
export const ANONYMOUS_PRINCIPAL: Principal = Object.freeze({ id: 'anonymous', kind: 'anonymous' })

/** 返回共享的匿名主体。 */
export function anonymousPrincipal(): Principal {
  return ANONYMOUS_PRINCIPAL
}

/** 创建带用途标识的系统主体。 */
export function systemPrincipal(purpose: string): Principal {
  return Object.freeze({ id: 'system', kind: 'system', purpose })
}

/** 创建服务主体；调用方须提供非空标识。 */
export function servicePrincipal(id: string, purpose: string): Principal {
  if (!id) throw new TypeError('Service principal id is required')
  return Object.freeze({ id, kind: 'service', purpose })
}

/** 判断主体是否为用户、服务或系统身份。 */
export function isAuthenticated(principal: Principal): boolean {
  return principal.kind === 'user' || principal.kind === 'service' || principal.kind === 'system'
}

/** Subject that can own a role binding. */
export type SubjectType = 'user' | 'membership' | 'service'

/** 角色绑定的主体类型和标识。 */
export interface Subject {
  type: SubjectType
  id: string
}

/**
 * Session-level restrictions a verified identity may carry.
 *
 * Restrictions are enforced by the HTTP adapter before scope and resource
 * authorization; routes must explicitly opt in via `allowSessionRestrictions`.
 * They are never trusted from request input.
 */
export const SESSION_RESTRICTIONS = {
  PASSWORD_CHANGE_REQUIRED: 'PASSWORD_CHANGE_REQUIRED'
} as const

/** One session restriction value. */
export type SessionRestriction = (typeof SESSION_RESTRICTIONS)[keyof typeof SESSION_RESTRICTIONS]
