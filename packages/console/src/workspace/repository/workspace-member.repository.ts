import { AuthorizationError, ConflictError, NotFoundError, isAuthorizationContext, type AuthorizationContext } from '@comlino/base'
import type { DataRepository, DatabaseService } from '@comlino/core/database'
import type { FilterQuery } from '@mikro-orm/core'
import { MembershipEntity, TenantRecord } from '../../tenant/domain/entity/index.js'
import { WORKSPACE_MEMBER_LIST, WORKSPACE_MEMBER_MANAGE } from '../domain/constant/workspace.constants.js'
import { WorkspaceEntity } from '../domain/entity/workspace.entity.js'
import { WorkspaceMemberEntity } from '../domain/entity/workspace-member.entity.js'
import { requireVerifiedScope } from '../../shared/verified-scope.js'

export class WorkspaceMemberRepository {
  constructor(private readonly db: DatabaseService) {}

  private readRepo(context: AuthorizationContext): DataRepository<WorkspaceMemberEntity> {
    return this.db.repository(
      WorkspaceMemberEntity,
      requireVerifiedScope(context, WORKSPACE_MEMBER_LIST),
      { idField: 'workspaceMemberId', creatableFields: ['userId'] }
    )
  }

  private writeRepo(context: AuthorizationContext): DataRepository<WorkspaceMemberEntity> {
    return this.db.repository(
      WorkspaceMemberEntity,
      requireVerifiedScope(context, WORKSPACE_MEMBER_MANAGE),
      { idField: 'workspaceMemberId', creatableFields: ['userId'] }
    )
  }

  async list(context: AuthorizationContext, workspaceId: string) {
    const tenantId = await this.requireWorkspace(context, workspaceId, WORKSPACE_MEMBER_LIST)
    const rows = await this.readRepo(context).find({}, { orderBy: { createdAt: 'asc' } })
    if (rows.length === 0) return []
    // Membership is a global identity table: the tenant filter is explicit.
    const members = await this.db
      .globalRepository(MembershipEntity, { idField: 'membershipId' })
      .find({ tenantId, status: 'ACTIVE', userId: { $in: rows.map(({ userId }) => userId) } } as FilterQuery<MembershipEntity>)
    const active = new Set(members.map(({ userId }) => userId))
    return rows.filter(({ userId }) => active.has(userId)).map(({ userId, createdAt }) => ({ userId, joinedAt: createdAt }))
  }

  async add(context: AuthorizationContext, workspaceId: string, userId: string): Promise<void> {
    const tenantId = await this.requireWorkspace(context, workspaceId, WORKSPACE_MEMBER_MANAGE)
    const where = { userId }
    try {
      await this.db.transaction(context, async () => {
        // Serialize additions with tenant membership removal before checking eligibility.
        const membership = await this.db
          .globalRepository(MembershipEntity, { idField: 'membershipId' })
          .findOne({ tenantId, userId, status: 'ACTIVE' } as FilterQuery<MembershipEntity>)
        if (!membership) throw new NotFoundError()
        const members = this.writeRepo(context)
        if (!(await members.findOne(where as FilterQuery<WorkspaceMemberEntity>))) {
          await members.create(where)
        }
      })
    } catch (error) {
      if (!(error instanceof ConflictError) || !(await this.writeRepo(context).findOne(where as FilterQuery<WorkspaceMemberEntity>))) {
        throw error
      }
    }
  }

  async remove(context: AuthorizationContext, workspaceId: string, userId: string): Promise<void> {
    await this.requireWorkspace(context, workspaceId, WORKSPACE_MEMBER_MANAGE)
    const members = this.writeRepo(context)
    const row = await members.findOne({ userId } as FilterQuery<WorkspaceMemberEntity>)
    if (row) await members.delete(row.workspaceMemberId)
  }

  private async requireWorkspace(context: AuthorizationContext, workspaceId: string, resource: string): Promise<string> {
    if (!isAuthorizationContext(context) || context.resource !== resource) throw new AuthorizationError()
    const { scope } = context
    if (scope.type !== 'workspace' || scope.workspaceId !== workspaceId) throw new NotFoundError()
    const verified = requireVerifiedScope(context, resource)
    const { tenantId } = scope
    const tenant = await this.db
      .globalRepository(TenantRecord, { idField: 'tenantId', applicationId: context.applicationId })
      .findOne({ tenantId, status: 'ACTIVE' } as FilterQuery<TenantRecord>)
    const workspace = tenant
      ? await this.db
          .repository(WorkspaceEntity, verified, { idField: 'workspaceId' })
          .findOne({ workspaceId, status: 'ACTIVE' } as FilterQuery<WorkspaceEntity>)
      : null
    if (!tenant || !workspace) throw new NotFoundError()
    return tenantId
  }
}
