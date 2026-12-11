import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import type { DatabaseService } from '@comlino/core/database'
import { TenantRepository, WorkspaceRepository } from '@comlino/core/database'
import { PROJECT_CREATE, PROJECT_LIST } from '../domain/constant/project.constants.js'
import { ProjectEntity } from '../domain/entity/project.entity.js'
import { WorkspaceEntity } from '../../workspace/domain/entity/index.js'

/**
 * Project persistence scoped by tenant + workspace.
 *
 * `WorkspaceRepository` ANDs both boundaries, so a caller cannot reach another
 * workspace's projects even with a valid tenant scope.
 */
export class ProjectRepository {
  private readonly read: WorkspaceRepository<ProjectEntity>
  private readonly create: WorkspaceRepository<ProjectEntity>
  private readonly workspace: TenantRepository<WorkspaceEntity>

  constructor(db: DatabaseService) {
    this.read = new WorkspaceRepository<ProjectEntity>(db, {
      entity: ProjectEntity,
      resource: PROJECT_LIST,
      idField: 'projectId',
      allowedSorts: ['code', 'name', 'createdAt']
    })
    this.create = new WorkspaceRepository<ProjectEntity>(db, {
      entity: ProjectEntity,
      resource: PROJECT_CREATE,
      idField: 'projectId',
      creatableFields: ['code', 'name', 'status']
    })
    // Referential check only: the parent workspace must exist inside the caller's
    // tenant. Authorized under the project resource the caller already holds, so
    // this cannot be used to enumerate other tenants' workspaces.
    this.workspace = new TenantRepository<WorkspaceEntity>(db, {
      entity: WorkspaceEntity,
      resource: PROJECT_CREATE,
      idField: 'workspaceId'
    })
  }

  /** Whether the parent workspace exists and is active in the caller's tenant. */
  async hasActiveWorkspace(context: AuthorizationContext, workspaceId: string): Promise<boolean> {
    const row = await this.workspace.findOne(context, { workspaceId, status: 'ACTIVE' } as FilterQuery<ProjectEntity>)
    return row !== null
  }

  /** Project by code inside the caller's tenant + workspace. */
  async findByCode(context: AuthorizationContext, code: string): Promise<ProjectEntity | null> {
    return (await this.read.findOne(context, { code } as FilterQuery<ProjectEntity>)) as ProjectEntity | null
  }

  /** List projects ordered by code. */
  async list(context: AuthorizationContext): Promise<ProjectEntity[]> {
    return (await this.read.find(context, {}, { orderBy: { code: 'asc' } })) as ProjectEntity[]
  }

  /** Create a project; a duplicate code surfaces as a conflict. */
  async createOne(
    context: AuthorizationContext,
    input: { code: string; name: string }
  ): Promise<ProjectEntity> {
    return (await this.create.create(context, { ...input, status: 'ACTIVE' })) as ProjectEntity
  }
}
