/** Deployment target / identity domain. Admin and portal are isolated. */
export type Realm = 'admin' | 'portal' | 'standalone'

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

export const ANONYMOUS_PRINCIPAL: Principal = Object.freeze({ id: 'anonymous', kind: 'anonymous' })

export function anonymousPrincipal(): Principal {
  return ANONYMOUS_PRINCIPAL
}

export function systemPrincipal(purpose: string): Principal {
  return Object.freeze({ id: 'system', kind: 'system', purpose })
}

export function servicePrincipal(id: string, purpose: string): Principal {
  if (!id) throw new TypeError('Service principal id is required')
  return Object.freeze({ id, kind: 'service', purpose })
}

export function isAuthenticated(principal: Principal): boolean {
  return principal.kind === 'user' || principal.kind === 'service' || principal.kind === 'system'
}

/** Subject that can own a role binding. */
export type SubjectType = 'user' | 'membership' | 'organization' | 'service'

export interface Subject {
  type: SubjectType
  id: string
}
