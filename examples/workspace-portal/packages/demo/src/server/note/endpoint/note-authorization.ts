import { AuthorizationError, NotFoundError, type AuthorizationContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'

/** Resolve the authenticated scope for note endpoints. */
export function requireNoteAuthorization(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

/** Ensure the selected workspace scope matches a workspace id in the route. */
export function assertWorkspaceScope(context: AuthorizationContext, workspaceId: string): string {
  const { scope } = context
  if (scope.type !== 'workspace' || scope.workspaceId !== workspaceId) throw new NotFoundError()
  return workspaceId
}
