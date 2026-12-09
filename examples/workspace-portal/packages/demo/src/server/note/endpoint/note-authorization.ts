import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'

/** Resolve the authenticated scope for note endpoints. */
export function requireNoteAuthorization(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}
