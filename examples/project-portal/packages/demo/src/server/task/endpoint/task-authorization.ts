import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'

/** Resolve the authenticated scope for task endpoints. */
export function requireTaskAuthorization(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}
