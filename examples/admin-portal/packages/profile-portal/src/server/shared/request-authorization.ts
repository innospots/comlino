import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'

/** Resolve the authenticated context or fail with the framework auth error. */
export function requireAuthorization(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}
