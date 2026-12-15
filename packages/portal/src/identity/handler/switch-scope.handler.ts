import type { DataScope, Principal } from '@comlino/base'
import type { IdentityService } from '@comlino/console'

/** Target selection accepted by `POST /api/auth/scope`. */
export interface SwitchScopeTarget {
  tenantId: string
  workspaceId?: string
  projectId?: string
}

/**
 * Validate ownership through the dedicated handler, then persist the selection
 * on the server-side session. Cookies are derived by the caller from the returned
 * scope, so both stores always carry the same values.
 */
export async function switchScope(
  identity: IdentityService,
  input: { principal: Principal; sessionId: string; target: SwitchScopeTarget }
): Promise<{ scope: DataScope; version: number }> {
  const required = input.target.projectId && input.target.workspaceId
    ? 'project'
    : input.target.workspaceId
      ? 'workspace'
      : 'tenant'
  const verified = await identity.scopeAccessHandler.verify({
    principal: input.principal,
    requested: input.target,
    required
  })
  const { version } = await identity.updateSessionScope(input.sessionId, verified)
  const scope: DataScope = {
    level: verified.level,
    ...(verified.tenantId !== undefined ? { tenantId: verified.tenantId } : {}),
    ...(verified.workspaceId !== undefined ? { workspaceId: verified.workspaceId } : {}),
    ...(verified.projectId !== undefined ? { projectId: verified.projectId } : {}),
    version
  }
  return { scope, version }
}
