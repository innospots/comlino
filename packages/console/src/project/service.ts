/**
 * Project service scoped by tenant + workspace.
 */
import { CommonCodes, ConflictError, NotFoundError, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ProjectEntity } from './entity.js'
import { WorkspaceEntity } from '../workspace/entity.js'

/** Tenant- and workspace-scoped project CRUD. */
export class ProjectService {
  constructor(
    private readonly options: { db: DatabaseService }
  ) {
  }

  /** Create a project under a workspace. */
  async create(input: { tenantId: string; workspaceId: string; code: string; name: string; actorId?: string }): Promise<{
    id: string
    code: string
    name: string
  }> {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(input.code)) {
      throw new ValidationError([{ field: 'code', code: 'INVALID', message: 'invalid code' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (!input.name?.trim()) {
      throw new ValidationError([{ field: 'name', code: 'REQUIRED', message: 'name is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    return this.options.db.withEntityManager(async (em) => {
      const workspace = await em.findOne(WorkspaceEntity, {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        status: 'ACTIVE'
      } as never)
      if (!workspace) throw new NotFoundError()
      const existing = await em.findOne(ProjectEntity, {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        code: input.code
      } as never)
      if (existing) throw new ConflictError(undefined, { field: 'code' })
      const entity = em.create(ProjectEntity, {
        tenantId: input.tenantId,
        workspaceId: input.workspaceId,
        code: input.code,
        name: input.name.trim(),
        status: 'ACTIVE',
        createdBy: input.actorId ?? 'system',
        updatedBy: input.actorId ?? 'system'
      } as never)
      em.persist(entity)
      await em.flush()
      return { id: entity.projectId, code: entity.code, name: entity.name }
    })
  }

  /** List projects in a workspace. */
  async list(tenantId: string, workspaceId: string): Promise<Array<{ id: string; code: string; name: string; status: string }>> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(ProjectEntity, { tenantId, workspaceId } as never, { orderBy: { code: 'asc' } as never })
    )
    return rows.map((row) => ({ id: row.projectId, code: row.code, name: row.name, status: row.status }))
  }

  /** Require an active project in the workspace. */
  async require(tenantId: string, workspaceId: string, projectId: string): Promise<{ id: string; code: string; name: string }> {
    const row = await this.options.db.withEntityManager((em) =>
      em.findOne(ProjectEntity, { projectId: projectId, tenantId, workspaceId, status: 'ACTIVE' } as never)
    )
    if (!row) throw new NotFoundError()
    return { id: row.projectId, code: row.code, name: row.name }
  }
}
