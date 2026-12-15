import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import type { DataRepository, DatabaseService } from '@comlino/core/database'
import { WORKSPACE_CREATE, WORKSPACE_LIST } from '../domain/constant/workspace.constants.js'
import { WorkspaceMemberRepository } from './workspace-member.repository.js'
import { WorkspaceEntity } from '../domain/entity/workspace.entity.js'
import { requireVerifiedScope } from '../../shared/verified-scope.js'

/**
 * Workspace persistence scoped by tenant.
 *
 * Two repository operations on purpose: create authorizes `workspace:create`,
 * list authorizes `workspace:list`. Sharing one would let a read grant create.
 * SQL scope conditions come from the entity's tenant inheritance; the verified
 * data scope supplies the current tenant.
 */
export class WorkspaceRepository {
  readonly members: WorkspaceMemberRepository

  constructor(private readonly db: DatabaseService) {
    this.members = new WorkspaceMemberRepository(db)
  }

  private readRepo(context: AuthorizationContext): DataRepository<WorkspaceEntity> {
    return this.db.repository(WorkspaceEntity, requireVerifiedScope(context, WORKSPACE_LIST), {
      idField: 'workspaceId',
      allowedSorts: ['code', 'name', 'createdAt']
    })
  }

  private createRepo(context: AuthorizationContext): DataRepository<WorkspaceEntity> {
    return this.db.repository(WorkspaceEntity, requireVerifiedScope(context, WORKSPACE_CREATE), {
      idField: 'workspaceId',
      creatableFields: ['code', 'name', 'status']
    })
  }

  /** List the caller's tenant workspaces, ordered by code. */
  async list(context: AuthorizationContext): Promise<WorkspaceEntity[]> {
    return (await this.readRepo(context).find({}, { orderBy: { code: 'asc' } })) as WorkspaceEntity[]
  }

  /** Find one workspace by code inside the caller's tenant. */
  async findByCode(context: AuthorizationContext, code: string): Promise<WorkspaceEntity | null> {
    return (await this.readRepo(context).findOne({ code } as FilterQuery<WorkspaceEntity>)) as WorkspaceEntity | null
  }

  /** Find an active workspace; used by parent-scope validation. */
  async findActive(context: AuthorizationContext, workspaceId: string): Promise<WorkspaceEntity | null> {
    return (await this.readRepo(context).findOne({
      workspaceId,
      status: 'ACTIVE'
    } as FilterQuery<WorkspaceEntity>)) as WorkspaceEntity | null
  }

  /** Create a workspace; a duplicate code surfaces as a conflict. */
  async createOne(
    context: AuthorizationContext,
    input: { code: string; name: string }
  ): Promise<WorkspaceEntity> {
    return (await this.createRepo(context).create({ ...input, status: 'ACTIVE' })) as WorkspaceEntity
  }
}
