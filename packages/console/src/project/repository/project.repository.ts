import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import type { DataRepository, DatabaseService } from '@comlino/core/database'
import { PROJECT_CREATE, PROJECT_LIST } from '../domain/constant/project.constants.js'
import { ProjectEntity } from '../domain/entity/project.entity.js'
import { WorkspaceEntity } from '../../workspace/domain/entity/index.js'
import { requireVerifiedScope } from '../../shared/verified-scope.js'

/**
 * Project persistence scoped by tenant + workspace.
 *
 * The entity's workspace inheritance ANDs both boundaries, so a caller cannot
 * reach another workspace's projects even with a valid tenant scope.
 */
export class ProjectRepository {
  constructor(private readonly db: DatabaseService) {}

  private readRepo(context: AuthorizationContext): DataRepository<ProjectEntity> {
    return this.db.repository(ProjectEntity, requireVerifiedScope(context, PROJECT_LIST), {
      idField: 'projectId',
      allowedSorts: ['code', 'name', 'createdAt']
    })
  }

  private createRepo(context: AuthorizationContext): DataRepository<ProjectEntity> {
    return this.db.repository(ProjectEntity, requireVerifiedScope(context, PROJECT_CREATE), {
      idField: 'projectId',
      creatableFields: ['code', 'name', 'status']
    })
  }

  /** Whether the parent workspace exists and is active in the caller's tenant. */
  async hasActiveWorkspace(context: AuthorizationContext, workspaceId: string): Promise<boolean> {
    // Referential check only: the parent workspace must exist inside the caller's
    // tenant. Authorized under the project resource the caller already holds, so
    // this cannot be used to enumerate other tenants' workspaces.
    const workspaceRepo = this.db.repository(WorkspaceEntity, requireVerifiedScope(context, PROJECT_CREATE), {
      idField: 'workspaceId'
    })
    const row = await workspaceRepo.findOne({
      workspaceId,
      status: 'ACTIVE'
    } as FilterQuery<WorkspaceEntity>)
    return row !== null
  }

  /** Project by code inside the caller's tenant + workspace. */
  async findByCode(context: AuthorizationContext, code: string): Promise<ProjectEntity | null> {
    return (await this.readRepo(context).findOne({ code } as FilterQuery<ProjectEntity>)) as ProjectEntity | null
  }

  /** List projects ordered by code. */
  async list(context: AuthorizationContext): Promise<ProjectEntity[]> {
    return (await this.readRepo(context).find({}, { orderBy: { code: 'asc' } })) as ProjectEntity[]
  }

  /** Create a project; a duplicate code surfaces as a conflict. */
  async createOne(
    context: AuthorizationContext,
    input: { code: string; name: string }
  ): Promise<ProjectEntity> {
    return (await this.createRepo(context).create({ ...input, status: 'ACTIVE' })) as ProjectEntity
  }
}
