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
  scopeContains,
  validatePredicate,
  type AuthorizationContext,
  type FieldAccess,
  type Predicate,
  type Principal,
  type RequestContext,
  type ScopeType
} from '@comlino/base'
import type { AccessPolicy, RouteDefinition } from '../api/index.js'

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

/**
 * Authentication port. Console identity implements it; Service never imports
 * Console. Returning undefined means anonymous.
 */
export interface AuthProvider {
  authenticate(request: AuthenticationRequest): Promise<Principal | undefined>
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
    private readonly authorizationPort: AuthorizationPort
  ) {}

  /** Authenticate; public routes may ignore an invalid token and stay anonymous. */
  async authenticate(request: AuthenticationRequest, optional = false): Promise<Principal | undefined> {
    try {
      return await this.authProvider.authenticate(request)
    } catch (error) {
      if (optional && error instanceof AuthenticationError) return undefined
      throw error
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
    const authorization = await this.authorizationPort.authorize({ context, resource, requiredScope })
    if (!isAuthorizationContext(authorization) || authorization.resource !== resource) {
      throw new AuthorizationError(AuthCodes.FORBIDDEN)
    }
    // The issued scope must not be broader than the request's selected scope.
    if (!scopeContains(context.scope, authorization.scope)) {
      throw new ScopeError(ScopeCodes.ACCESS_DENIED)
    }
    return authorization
  }
}

export { ANONYMOUS_PRINCIPAL, isAuthenticated }
