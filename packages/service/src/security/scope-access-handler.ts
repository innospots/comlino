/**
 * Dedicated data-scope ownership handler.
 *
 * Authentication proves who the caller is; this handler proves the selected
 * tenant/workspace/project belongs to the caller before any business handler or
 * resource authorization runs. It issues a branded VerifiedDataScope that the
 * data layer accepts.
 */
import {
  AuthCodes,
  AuthorizationError,
  NotFoundError,
  VERIFIED_DATA_SCOPE_BRAND,
  type DataScopeRequirement,
  type Principal,
  type VerifiedDataScope
} from '@comlino/base'

/** Ownership lookups implemented by Console. */
export interface ScopeOwnershipPort {
  findTenant(tenantId: string): Promise<{ status: string } | undefined>
  findMembership(userId: string, tenantId: string): Promise<{ id: string; status: string } | undefined>
  findWorkspace?(tenantId: string, workspaceId: string): Promise<{ status: string } | undefined>
  findProject?(tenantId: string, workspaceId: string, projectId: string): Promise<{ status: string } | undefined>
  findWorkspaceMembership?(userId: string, tenantId: string, workspaceId: string): Promise<{ id: string } | undefined>
  findProjectMembership?(
    userId: string,
    tenantId: string,
    workspaceId: string,
    projectId: string
  ): Promise<{ id: string } | undefined>
}

/** Untrusted requested ids and the route's minimum requirement. */
export interface ScopeVerifyInput {
  principal: Principal
  requested: { tenantId?: string; workspaceId?: string; projectId?: string }
  required: DataScopeRequirement
  /** Also verify workspace/project membership when the route asks for it. */
  workspaceMembership?: boolean
  projectMembership?: boolean
  /** Business scope version carried by the session. */
  version?: number
}

const DEPTH: Record<DataScopeRequirement, number> = { tenant: 1, workspace: 2, project: 3 }

/** Internal issuer; only ScopeAccessHandler calls it. */
export function issueVerifiedDataScope(input: {
  level: DataScopeRequirement
  tenantId: string
  workspaceId?: string
  projectId?: string
  version?: number
}): VerifiedDataScope {
  return Object.freeze({
    level: input.level,
    tenantId: input.tenantId,
    ...(input.workspaceId !== undefined ? { workspaceId: input.workspaceId } : {}),
    ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
    version: input.version ?? 0,
    [VERIFIED_DATA_SCOPE_BRAND]: true as const
  }) as VerifiedDataScope
}

function forbidden(reason: string): AuthorizationError {
  return new AuthorizationError(AuthCodes.FORBIDDEN, { reason })
}

/** Audit event emitted when ownership verification rejects a scope. */
export interface ScopeDeniedEvent {
  principalId: string
  principalKind: Principal['kind']
  reason: string
  required: DataScopeRequirement
  requested: { tenantId?: string; workspaceId?: string; projectId?: string }
}

/** Verification outcome plus optional denial observer. */
export interface ScopeAccessHandlerOptions {
  onDenied?: (event: ScopeDeniedEvent) => void | Promise<void>
}

/** Verify membership and parent chain; return a branded data scope. */
export class ScopeAccessHandler {
  constructor(
    private readonly ownership: ScopeOwnershipPort,
    private readonly options: ScopeAccessHandlerOptions = {}
  ) {}

  private async fail(
    input: ScopeVerifyInput,
    reason: string,
    error: Error
  ): Promise<never> {
    await this.options.onDenied?.({
      principalId: input.principal.id,
      principalKind: input.principal.kind,
      reason,
      required: input.required,
      requested: input.requested
    })
    throw error
  }

  async verify(input: ScopeVerifyInput): Promise<VerifiedDataScope> {
    const { principal, requested, required } = input
    if (principal.kind === 'anonymous') throw forbidden('data scope requires authentication')

    const { tenantId, workspaceId, projectId } = requested
    if (!tenantId) return this.fail(input, 'tenant_scope_required', forbidden('tenant data scope required'))
    if (required === 'workspace' && !workspaceId) {
      return this.fail(input, 'workspace_scope_required', forbidden('workspace data scope required'))
    }
    if (required === 'project' && (!workspaceId || !projectId)) {
      return this.fail(input, 'project_scope_required', forbidden('project data scope required'))
    }
    if (workspaceId !== undefined && workspaceId === '') {
      return this.fail(input, 'workspace_scope_required', forbidden('workspace data scope required'))
    }
    if (projectId !== undefined && projectId === '') {
      return this.fail(input, 'project_scope_required', forbidden('project data scope required'))
    }

    const level: DataScopeRequirement = projectId ? 'project' : workspaceId ? 'workspace' : 'tenant'
    if (projectId && !workspaceId) return this.fail(input, 'scope_chain_invalid', new NotFoundError())
    if (DEPTH[level] < DEPTH[required]) {
      return this.fail(input, 'scope_too_broad', forbidden('data scope is too broad'))
    }

    const tenant = await this.ownership.findTenant(tenantId)
    if (!tenant) return this.fail(input, 'tenant_not_owned', new NotFoundError())
    if (tenant.status !== 'ACTIVE') return this.fail(input, 'tenant_disabled', forbidden('tenant is disabled'))

    if (principal.kind === 'user') {
      const membership = await this.ownership.findMembership(principal.id, tenantId)
      if (!membership || membership.status !== 'ACTIVE') {
        return this.fail(input, 'membership_not_active', new NotFoundError())
      }
    }

    if (workspaceId) {
      if (!this.ownership.findWorkspace) {
        return this.fail(input, 'workspace_not_owned', new NotFoundError())
      }
      const workspace = await this.ownership.findWorkspace(tenantId, workspaceId)
      if (!workspace) return this.fail(input, 'workspace_not_owned', new NotFoundError())
      if (workspace.status !== 'ACTIVE') {
        return this.fail(input, 'workspace_disabled', forbidden('workspace is disabled'))
      }
      if (input.workspaceMembership && principal.kind === 'user') {
        const member = this.ownership.findWorkspaceMembership
          ? await this.ownership.findWorkspaceMembership(principal.id, tenantId, workspaceId)
          : undefined
        if (!member) return this.fail(input, 'workspace_membership_required', new NotFoundError())
      }
    }
    if (projectId && workspaceId) {
      if (!this.ownership.findProject) {
        return this.fail(input, 'project_not_owned', new NotFoundError())
      }
      const project = await this.ownership.findProject(tenantId, workspaceId, projectId)
      if (!project) return this.fail(input, 'project_not_owned', new NotFoundError())
      if (project.status !== 'ACTIVE') {
        return this.fail(input, 'project_disabled', forbidden('project is disabled'))
      }
      if (input.projectMembership && principal.kind === 'user') {
        const member = this.ownership.findProjectMembership
          ? await this.ownership.findProjectMembership(principal.id, tenantId, workspaceId, projectId)
          : undefined
        if (!member) return this.fail(input, 'project_membership_required', new NotFoundError())
      }
    }

    return issueVerifiedDataScope({
      level,
      tenantId,
      ...(workspaceId !== undefined ? { workspaceId } : {}),
      ...(projectId !== undefined ? { projectId } : {}),
      ...(input.version !== undefined ? { version: input.version } : {})
    })
  }
}
