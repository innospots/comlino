import { AuthorizationError, ConflictError, NotFoundError, isAuthorizationContext, type AuthorizationContext } from '@comlino/base'
import { WorkspaceRepository, type DatabaseService } from '@comlino/core/database'
import { MembershipEntity, TenantRecord } from '../../tenant/domain/entity/index.js'
import { WORKSPACE_MEMBER_LIST, WORKSPACE_MEMBER_MANAGE } from '../domain/constant/workspace.constants.js'
import { WorkspaceEntity } from '../domain/entity/workspace.entity.js'
import { WorkspaceMemberEntity } from '../domain/entity/workspace-member.entity.js'

export class WorkspaceMemberRepository {
  private readonly read: WorkspaceRepository<WorkspaceMemberEntity>
  private readonly write: WorkspaceRepository<WorkspaceMemberEntity>

  constructor(private readonly db: DatabaseService) {
    const options = {
      entity: WorkspaceMemberEntity,
      idField: 'workspaceMemberId',
      creatableFields: ['userId']
    }
    this.read = new WorkspaceRepository(db, { ...options, resource: WORKSPACE_MEMBER_LIST })
    this.write = new WorkspaceRepository(db, { ...options, resource: WORKSPACE_MEMBER_MANAGE })
  }

  async list(context: AuthorizationContext, workspaceId: string) {
    const tenantId = await this.requireWorkspace(context, workspaceId, WORKSPACE_MEMBER_LIST)
    const rows = await this.read.find(context, {}, { orderBy: { createdAt: 'asc' } })
    if (rows.length === 0) return []
    const members = await this.db.withEntityManager((em) =>
      em.find(MembershipEntity, { tenantId, status: 'ACTIVE', userId: { $in: rows.map(({ userId }) => userId) } })
    )
    const active = new Set(members.map(({ userId }) => userId))
    return rows.filter(({ userId }) => active.has(userId)).map(({ userId, createdAt }) => ({ userId, joinedAt: createdAt }))
  }

  async add(context: AuthorizationContext, workspaceId: string, userId: string): Promise<void> {
    const tenantId = await this.requireWorkspace(context, workspaceId, WORKSPACE_MEMBER_MANAGE)
    const where = { userId }
    try {
      await this.db.transaction(context, async (em) => {
        const activeMember = { tenantId, userId, status: 'ACTIVE' } as const
        // Serialize additions with tenant membership removal before checking eligibility.
        const matched = await em.nativeUpdate(MembershipEntity, activeMember, { status: 'ACTIVE' })
        if (!matched && !(await em.findOne(MembershipEntity, activeMember))) throw new NotFoundError()
        if (!(await this.write.findOne(context, where))) await this.write.create(context, where)
      })
    } catch (error) {
      if (!(error instanceof ConflictError) || !(await this.write.findOne(context, where))) throw error
    }
  }

  async remove(context: AuthorizationContext, workspaceId: string, userId: string): Promise<void> {
    await this.requireWorkspace(context, workspaceId, WORKSPACE_MEMBER_MANAGE)
    const row = await this.write.findOne(context, { userId })
    if (row) await this.write.delete(context, row.workspaceMemberId)
  }

  private async requireWorkspace(context: AuthorizationContext, workspaceId: string, resource: string): Promise<string> {
    if (!isAuthorizationContext(context) || context.resource !== resource) throw new AuthorizationError()
    const { scope } = context
    if (scope.type !== 'workspace' || scope.workspaceId !== workspaceId) throw new NotFoundError()
    const { tenantId } = scope
    await this.db.withEntityManager(async (em) => {
      const tenant = await em.findOne(TenantRecord, { tenantId, applicationId: context.applicationId, status: 'ACTIVE' })
      if (!tenant || !(await em.findOne(WorkspaceEntity, { tenantId, workspaceId, status: 'ACTIVE' }))) {
        throw new NotFoundError()
      }
    })
    return tenantId
  }
}
