import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import type { DatabaseService } from '@comlino/core/database'
import { TenantRepository } from '@comlino/core/database'
import { WORKSPACE_CREATE, WORKSPACE_LIST } from '../domain/constant/workspace.constants.js'
import { WorkspaceMemberRepository } from './workspace-member.repository.js'
import { WorkspaceEntity } from '../domain/entity/workspace.entity.js'

/**
 * Workspace persistence scoped by tenant.
 *
 * Two repositories on purpose: create authorizes `workspace:create`, list
 * authorizes `workspace:list`. Sharing one would let a read grant create.
 */
export class WorkspaceRepository {
  readonly members: WorkspaceMemberRepository
  private readonly read: TenantRepository<WorkspaceEntity>
  private readonly create: TenantRepository<WorkspaceEntity>

  constructor(db: DatabaseService) {
    this.members = new WorkspaceMemberRepository(db)
    this.read = new TenantRepository<WorkspaceEntity>(db, {
      entity: WorkspaceEntity,
      resource: WORKSPACE_LIST,
      idField: 'workspaceId',
      allowedSorts: ['code', 'name', 'createdAt']
    })
    this.create = new TenantRepository<WorkspaceEntity>(db, {
      entity: WorkspaceEntity,
      resource: WORKSPACE_CREATE,
      idField: 'workspaceId',
      creatableFields: ['code', 'name', 'status']
    })
  }

  /** List the caller's tenant workspaces, ordered by code. */
  async list(context: AuthorizationContext): Promise<WorkspaceEntity[]> {
    return (await this.read.find(context, {}, { orderBy: { code: 'asc' } })) as WorkspaceEntity[]
  }

  /** Find one workspace by code inside the caller's tenant. */
  async findByCode(context: AuthorizationContext, code: string): Promise<WorkspaceEntity | null> {
    return (await this.read.findOne(context, { code } as FilterQuery<WorkspaceEntity>)) as WorkspaceEntity | null
  }

  /** Find an active workspace; used by parent-scope validation. */
  async findActive(context: AuthorizationContext, workspaceId: string): Promise<WorkspaceEntity | null> {
    return (await this.read.findOne(context, { workspaceId, status: 'ACTIVE' } as FilterQuery<WorkspaceEntity>)) as WorkspaceEntity | null
  }

  /** Create a workspace; a duplicate code surfaces as a conflict. */
  async createOne(
    context: AuthorizationContext,
    input: { code: string; name: string }
  ): Promise<WorkspaceEntity> {
    return (await this.create.create(context, { ...input, status: 'ACTIVE' })) as WorkspaceEntity
  }
}
