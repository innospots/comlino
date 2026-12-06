/**
 * Workspace service scoped by tenant.
 */
import { CommonCodes, ConflictError, NotFoundError, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { WorkspaceEntity } from './entity.js'

/** Tenant-scoped workspace operations. */
export class WorkspaceService {
  constructor(
    private readonly options: { db: DatabaseService }
  ) {
  }

  /** Create a tenant-scoped workspace. */
  async create(input: { tenantId: string; code: string; name: string; actorId?: string }): Promise<{
    id: string
    code: string
    name: string
    tenantId: string
    status: string
  }> {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/.test(input.code)) {
      throw new ValidationError([{ field: 'code', code: 'INVALID', message: 'invalid code' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (!input.name?.trim()) {
      throw new ValidationError([{ field: 'name', code: 'REQUIRED', message: 'name is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    return this.options.db.withEntityManager(async (em) => {
      const existing = await em.findOne(WorkspaceEntity, { tenantId: input.tenantId, code: input.code } as never)
      if (existing) throw new ConflictError(undefined, { field: 'code' })
      const workspace = em.create(WorkspaceEntity, {
        tenantId: input.tenantId,
        code: input.code,
        name: input.name.trim(),
        status: 'ACTIVE',
        createdBy: input.actorId ?? 'system',
        updatedBy: input.actorId ?? 'system'
      } as never)
      em.persist(workspace)
      await em.flush()
      return { id: workspace.workspaceId, code: workspace.code, name: workspace.name, tenantId: workspace.tenantId, status: workspace.status }
    })
  }

  /** List workspaces for a tenant. */
  async list(tenantId: string): Promise<Array<{ id: string; code: string; name: string; status: string }>> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(WorkspaceEntity, { tenantId } as never, { orderBy: { code: 'asc' } as never })
    )
    return rows.map((row) => ({ id: row.workspaceId, code: row.code, name: row.name, status: row.status }))
  }

  /** Require an active workspace in the tenant. */
  async require(tenantId: string, workspaceId: string): Promise<{ id: string; code: string; name: string }> {
    const row = await this.options.db.withEntityManager((em) =>
      em.findOne(WorkspaceEntity, { workspaceId: workspaceId, tenantId, status: 'ACTIVE' } as never)
    )
    if (!row) throw new NotFoundError()
    return { id: row.workspaceId, code: row.code, name: row.name }
  }
}
