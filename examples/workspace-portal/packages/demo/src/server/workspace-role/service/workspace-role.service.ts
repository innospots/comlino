import { NotFoundError, ValidationError, type AuthorizationContext } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { WorkspaceMemberEntity, type IamService } from '@comlino/console'
import type { FilterQuery } from '@mikro-orm/core'
import { WorkspaceMemberRoleRepository } from '../repository/workspace-member-role.repository.js'
import {
  WORKSPACE_BASIC_RESOURCES,
  WORKSPACE_BASIC_ROLE,
  WORKSPACE_ROLE_CODES,
  WORKSPACE_ROLE_LABELS,
  WORKSPACE_ROLE_RESOURCES,
  type WorkspaceRoleCode
} from '../domain/constants/workspace-role.constants.js'

interface WorkspaceBinding {
  id: string
  roleId: string
  subjectType: string
  subjectId: string
  scopeType: string
  status: string
}

/** Manage workspace member roles: example table + IAM workspace-scoped bindings. */
export class WorkspaceRoleService {
  private readonly roles: WorkspaceMemberRoleRepository

  constructor(
    private readonly db: DatabaseService,
    private readonly iam: IamService
  ) {
    this.roles = new WorkspaceMemberRoleRepository(db)
  }

  list(context: AuthorizationContext): Promise<Array<{ userId: string; role: WorkspaceRoleCode }>> {
    return this.roles.list(context).then((rows) =>
      rows.map((row) => ({ userId: row.userId, role: row.roleCode }))
    )
  }

  async assign(
    context: AuthorizationContext,
    workspaceId: string,
    userId: string,
    roleCode: WorkspaceRoleCode
  ): Promise<{ userId: string; role: WorkspaceRoleCode }> {
    if (!WORKSPACE_ROLE_CODES.includes(roleCode)) {
      throw new ValidationError(
        [{ field: 'role', code: 'INVALID', message: `role must be one of ${WORKSPACE_ROLE_CODES.join(', ')}` }],
        undefined
      )
    }
    const tenantId = 'tenantId' in context.scope ? context.scope.tenantId : undefined
    if (!tenantId) throw new NotFoundError()
    const membership = await this.db
      .boundaryRepository(WorkspaceMemberEntity, { tenantId, workspaceId })
      .findOne({ tenantId, workspaceId, userId } as FilterQuery<WorkspaceMemberEntity>)
    if (!membership) throw new NotFoundError()

    await this.ensureBasicBinding(tenantId, userId)
    const roleId = await this.ensureRole(tenantId, roleCode, WORKSPACE_ROLE_RESOURCES[roleCode])
    const existing = await this.roles.findForUser(context, userId)
    if (existing && existing.roleCode === roleCode && existing.bindingId !== undefined) {
      return { userId, role: roleCode }
    }
    if (existing?.bindingId !== undefined) {
      try {
        await this.iam.revokeBinding(existing.bindingId, tenantId)
      } catch {
        // Already revoked bindings can be ignored while replacing the role.
      }
    }
    const binding = await this.iam.createBinding(
      {
        roleId,
        subjectType: 'user',
        subjectId: userId,
        scope: { type: 'workspace', tenantId, workspaceId }
      },
      tenantId
    )
    await this.roles.save(context, existing, { userId, roleCode, bindingId: binding.id })
    return { userId, role: roleCode }
  }

  async remove(context: AuthorizationContext, userId: string): Promise<void> {
    const tenantId = 'tenantId' in context.scope ? context.scope.tenantId : undefined
    if (!tenantId) throw new NotFoundError()
    const existing = await this.roles.findForUser(context, userId)
    if (!existing) return
    if (existing.bindingId !== undefined) {
      try {
        await this.iam.revokeBinding(existing.bindingId, tenantId)
      } catch {
        // A binding may already have been revoked by an administrator.
      }
    }
    await this.roles.remove(context, existing)
  }

  private async ensureBasicBinding(tenantId: string, userId: string): Promise<void> {
    const roleId = await this.ensureRole(tenantId, WORKSPACE_BASIC_ROLE, WORKSPACE_BASIC_RESOURCES)
    const bindings = (await this.iam.listBindings(roleId, tenantId)) as WorkspaceBinding[]
    const existing = bindings.find(
      (binding) =>
        binding.status === 'ACTIVE' &&
        binding.subjectType === 'user' &&
        binding.subjectId === userId &&
        binding.scopeType === 'tenant'
    )
    if (existing) return
    await this.iam.createBinding(
      { roleId, subjectType: 'user', subjectId: userId, scope: { type: 'tenant', tenantId } },
      tenantId
    )
  }

  private async ensureRole(tenantId: string, code: string, resources: string[]): Promise<string> {
    const roles = await this.iam.listRoles(tenantId)
    const existing = roles.find((entry) => entry.code === code)
    let roleId: string
    if (existing) {
      roleId = existing.id
    } else {
      const created = await this.iam.createRole({
        tenantId,
        code,
        name: WORKSPACE_ROLE_LABELS[code as WorkspaceRoleCode] ?? code,
        description: `Example workspace role ${code}`,
        system: false
      })
      roleId = created.id
    }
    await this.iam.setGrants(roleId, resources.map((resourceKey) => ({ resourceKey })), tenantId)
    return roleId
  }
}
