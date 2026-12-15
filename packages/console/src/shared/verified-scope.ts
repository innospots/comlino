import {
  AuthorizationError,
  isAuthorizationContext,
  isVerifiedDataScope,
  type AuthorizationContext,
  type VerifiedDataScope
} from '@comlino/base'

/**
 * Extract the verified data scope for a Console repository operation.
 *
 * The repository still enforces its resource code (defence in depth) and only
 * accepts a data scope issued by the framework's ScopeAccessHandler; a bare
 * `scope` object or a forged plain object is rejected.
 */
export function requireVerifiedScope(
  context: AuthorizationContext,
  resource: string
): VerifiedDataScope {
  if (!isAuthorizationContext(context) || context.resource !== resource) {
    throw new AuthorizationError()
  }
  if (!isVerifiedDataScope(context.dataScope)) {
    throw new AuthorizationError(undefined, { reason: 'verified data scope required' })
  }
  return context.dataScope
}
