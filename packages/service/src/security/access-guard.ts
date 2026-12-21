/**
 * Authentication/authorization ports and access guard.
 *
 * Service does not import Console. AuthProvider and AuthorizationPort are implemented
 * by identity/IAM; AccessGuard enforces authentication -> scope -> resource order and
 * defaults to deny.
 */
import {
  ANONYMOUS_PRINCIPAL,
  AuthCodes,
  AuthenticationError,
  AuthorizationError,
  AUTHORIZATION_CONTEXT_BRAND,
  ScopeError,
  ScopeCodes,
  isAuthenticated,
  isAuthorizationContext,
  parseScopeKey,
  scopeContains,
  validatePredicate,
  type AuthorizationContext,
  type DataScope,
  type FieldAccess,
  type Predicate,
  type Principal,
  type RequestContext,
  type Scope,
  type ScopeType,
  type SessionRestriction,
  type VerifiedDataScope
} from '@comlino/base'
import type { AccessPolicy, RouteDefinition } from '../api/index.js'

/**
 * Realm policy for which scopes a principal may select.
 *
 * A client supplies the scope selector on every request; this policy is the
 * server-side clamp. It is deliberately a port rather than a hard-coded rule so
 * a deployment can narrow (never widen) the default without touching Service.
 */
export interface ScopePolicy {
  /** Whether the principal may operate in the selected scope. */
  allows(principal: Principal, scope: Scope): boolean
}

/**
 * Default realm policy: which scopes a principal may select.
 *
 * The Admin realm authorizes at `system`; the Portal realm authorizes inside a
 * tenant. Portal deliberately does **not** allow `platform`: `mandatoryPredicate`
 * has no tenant boundary for platform (and `assertResourceScope` accepts platform
 * as satisfying a `tenant` requirement), so allowing it would let a portal token
 * be authorized with no tenant filter at all.
 *
 * When a credential declares `principal.scopeKey`, that ceiling also applies: the
 * realm default can only narrow it, never widen it.
 */
export function defaultScopePolicy(realm: string): ScopePolicy {
  const admin = realm === 'admin' || realm === 'standalone'
  return {
    allows(principal: Principal, scope: Scope): boolean {
      if (principal.kind === 'system' || principal.kind === 'service') return true
      if (principal.scopeKey) {
        try {
          if (!scopeContains(parseScopeKey(principal.scopeKey), scope)) return false
        } catch {
          // A malformed ceiling must not silently become "allow anything".
          return false
        }
      }
      if (admin) return scope.type === 'system' || scope.type === 'platform' || 'tenantId' in scope
      // Portal: only scopes that carry a tenant boundary.
      return 'tenantId' in scope
    }
  }
}

/** Verified transport inputs for an AuthProvider. */
export interface AuthenticationRequest {
  headers: Record<string, string | string[] | undefined>
  applicationId: string
  realm: string
  requestId: string
  traceId: string
  ip?: string
  userAgent?: string
}

/** Verified identity plus optional server-side session data scope. */
export interface AuthenticatedIdentity {
  principal: Principal
  session?: {
    id: string
    dataScope: DataScope
    /** Restrictions enforced by the HTTP adapter before scope/authorization. */
    restrictions?: ReadonlyArray<SessionRestriction>
  }
}

/**
 * Authentication port. Console identity implements it; Service never imports
 * Console. Returning undefined means anonymous.
 */
export interface AuthProvider {
  authenticate(request: AuthenticationRequest): Promise<Principal | undefined>
  /** When implemented, also returns the session's authoritative data scope. */
  authenticateIdentity?(request: AuthenticationRequest): Promise<AuthenticatedIdentity | undefined>
  /** Persist a verified scope after a legacy session's cookie fallback is checked. */
  commitScope?(sessionId: string, scope: VerifiedDataScope): Promise<{ version: number } | void>
  /** Optional session revocation check for long-lived connections. */
  revalidate?(principal: Principal): Promise<boolean>
}

/** Auth provider that always returns anonymous. */
export class AnonymousAuthProvider implements AuthProvider {
  async authenticate(): Promise<Principal | undefined> {
    return undefined
  }
}

/** Resource/scope authorization request. */
export interface AuthorizationRequest {
  context: RequestContext
  resource: string
  requiredScope: ScopeType
}

/**
 * Authorization port. Implementations resolve role bindings, grants, data
 * policies and issue the branded context. Default is deny.
 */
export interface AuthorizationPort {
  authorize(request: AuthorizationRequest): Promise<AuthorizationContext>
}

/** Authorization port that denies every request. */
export class DefaultDenyAuthorizationPort implements AuthorizationPort {
  async authorize(): Promise<AuthorizationContext> {
    throw new AuthorizationError(AuthCodes.FORBIDDEN)
  }
}

/** Internal inputs for issuing a branded authorization context. */
export interface AuthorizationContextInput {
  context: RequestContext
  resource: string
  policyVersion: string
  rowPredicate?: Predicate
  fields?: Readonly<Record<string, FieldAccess>>
  grantId?: string
  dataPolicyId?: string
}

/**
 * Framework-internal issuer. Only authorization implementations call this;
 * business code cannot fabricate an enforceable context via TypeScript types.
 */
export function issueAuthorizationContext(input: AuthorizationContextInput): AuthorizationContext {
  const context = input.context
  return Object.freeze({
    ...context,
    resource: input.resource,
    policyVersion: input.policyVersion,
    rowPredicate: validatePredicate(input.rowPredicate ?? { op: 'and', children: [] }),
    fields: Object.freeze({ ...(input.fields ?? {}) }),
    grantId: input.grantId,
    dataPolicyId: input.dataPolicyId,
    [AUTHORIZATION_CONTEXT_BRAND]: true as const
  }) as AuthorizationContext
}

/**
 * Access guard implements the mandatory order: authenticate, validate scope,
 * authorize resource. Public routes still resolve an optional identity but
 * never require it.
 */
export class AccessGuard {
  constructor(
    private readonly authProvider: AuthProvider,
    private readonly authorizationPort: AuthorizationPort,
    private readonly scopePolicy?: ScopePolicy
  ) {}

  /** Authenticate; public routes may ignore an invalid token and stay anonymous. */
  async authenticate(request: AuthenticationRequest, optional = false): Promise<Principal | undefined> {
    return (await this.authenticateIdentity(request, optional))?.principal
  }

  /** Authenticate and carry the session's authoritative data scope when available. */
  async authenticateIdentity(
    request: AuthenticationRequest,
    optional = false
  ): Promise<AuthenticatedIdentity | undefined> {
    try {
      if (this.authProvider.authenticateIdentity) {
        return await this.authProvider.authenticateIdentity(request)
      }
      const principal = await this.authProvider.authenticate(request)
      return principal ? { principal } : undefined
    } catch (error) {
      if (optional && error instanceof AuthenticationError) return undefined
      throw error
    }
  }

  /** Persist a verified legacy-session scope; no-op when the provider has no writer. */
  async commitScope(sessionId: string, scope: VerifiedDataScope): Promise<{ version?: number }> {
    const result = await this.authProvider.commitScope?.(sessionId, scope)
    return result?.version !== undefined ? { version: result.version } : {}
  }

  /**
   * Reject a scope the realm does not allow for resource authorization.
   *
   * The selected scope is client input (`x-comlino-scope`, tenant headers). The
   * scope decides *which* role bindings are consulted, so a Portal token must
   * never be authorized in `system` scope even if it asks for it: the clamp is
   * applied to the authorization scope, before bindings are resolved.
   *
   * Routes that only require a session (`authenticated`) are not clamped: tenant
   * discovery has to run before the caller has picked a tenant, and it returns
   * only the principal's own memberships.
   */
  private assertScopeAllowed(principal: Principal, scope: Scope): void {
    if (!this.scopePolicy) return
    if (!this.scopePolicy.allows(principal, scope)) {
      throw new ScopeError(ScopeCodes.ACCESS_DENIED, { reason: `scope ${scope.type} is not available` })
    }
  }

  /** Enforce authentication -> scope -> resource authorization for a route. */
  async guard(
    route: RouteDefinition,
    context: RequestContext,
    access: AccessPolicy = route.access
  ): Promise<AuthorizationContext | undefined> {
    switch (access.type) {
      case 'public':
        return undefined
      case 'authenticated':
        if (!isAuthenticated(context.principal)) throw new AuthenticationError()
        return undefined
      case 'service':
      case 'internal':
        if (context.principal.kind !== 'service' && context.principal.kind !== 'system') {
          throw new AuthorizationError(AuthCodes.FORBIDDEN)
        }
        return this.authorize(context, access.resource, 'system')
      case 'resource': {
        if (!isAuthenticated(context.principal)) throw new AuthenticationError()
        return this.authorize(context, access.resource, access.scope)
      }
    }
  }

  private async authorize(
    context: RequestContext,
    resource: string,
    requiredScope: ScopeType
  ): Promise<AuthorizationContext> {
    // A capability route may be reachable at a broader scope than the resource
    // needs (`system` satisfies a `tenant` requirement); the realm clamp still
    // applies to whatever scope was actually selected.
    this.assertScopeAllowed(context.principal, context.scope)
    const authorization = await this.authorizationPort.authorize({ context, resource, requiredScope })
    if (!isAuthorizationContext(authorization) || authorization.resource !== resource) {
      throw new AuthorizationError(AuthCodes.FORBIDDEN)
    }
    // The issued scope must not be broader than the request's selected scope.
    if (!scopeContains(context.scope, authorization.scope)) {
      throw new ScopeError(ScopeCodes.ACCESS_DENIED)
    }
    if (authorization.scope !== context.scope) {
      this.assertScopeAllowed(context.principal, authorization.scope)
    }
    return authorization
  }
}

export { ANONYMOUS_PRINCIPAL, isAuthenticated }
