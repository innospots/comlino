import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import { WorkspaceRepository, type DatabaseService } from '@comlino/core/database'
import { WorkspaceMemberRoleEntity } from '../domain/entity/workspace-member-role.entity.js'
import type { WorkspaceRoleCode } from '../domain/constants/workspace-role.constants.js'

/** Request-scoped persistence for workspace member role assignments. */
export class WorkspaceMemberRoleRepository {
  private readonly read: WorkspaceRepository<WorkspaceMemberRoleEntity>
  private readonly write: WorkspaceRepository<WorkspaceMemberRoleEntity>

  constructor(db: DatabaseService) {
    const options = {
      entity: WorkspaceMemberRoleEntity,
      idField: 'memberRoleId',
      creatableFields: ['userId', 'roleCode', 'bindingId'],
      updatableFields: ['roleCode', 'bindingId']
    }
    this.read = new WorkspaceRepository(db, { ...options, resource: 'workspace.member:list' })
    this.write = new WorkspaceRepository(db, { ...options, resource: 'workspace.member:manage' })
  }

  async list(context: AuthorizationContext): Promise<WorkspaceMemberRoleEntity[]> {
    return (await this.read.find(context, {}, { orderBy: { createdAt: 'asc' } })) as WorkspaceMemberRoleEntity[]
  }

  async findForUser(context: AuthorizationContext, userId: string): Promise<WorkspaceMemberRoleEntity | null> {
    return (await this.write.findOne(context, { userId } as FilterQuery<WorkspaceMemberRoleEntity>)) as WorkspaceMemberRoleEntity | null
  }

  async save(
    context: AuthorizationContext,
    existing: WorkspaceMemberRoleEntity | null,
    input: { userId: string; roleCode: WorkspaceRoleCode; bindingId?: string }
  ): Promise<WorkspaceMemberRoleEntity> {
    if (existing) {
      return (await this.write.update(context, existing.memberRoleId, {
        roleCode: input.roleCode,
        ...(input.bindingId !== undefined ? { bindingId: input.bindingId } : {})
      })) as WorkspaceMemberRoleEntity
    }
    return (await this.write.create(context, {
      userId: input.userId,
      roleCode: input.roleCode,
      ...(input.bindingId !== undefined ? { bindingId: input.bindingId } : {})
    })) as WorkspaceMemberRoleEntity
  }

  async remove(context: AuthorizationContext, existing: WorkspaceMemberRoleEntity): Promise<void> {
    await this.write.delete(context, existing.memberRoleId)
  }
}
