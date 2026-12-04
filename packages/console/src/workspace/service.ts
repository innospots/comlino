/**
 * Workspace service scoped by tenant.
 */
import { ConflictError, NotFoundError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { WorkspaceEntity } from './entity.js'

/** Tenant-scoped workspace operations. */
export class WorkspaceService {
  constructor(
    private readonly options: { db: DatabaseService }
  ) {
  }

  /** Create a tenant-scoped workspace. */
  async create(input: { tenantId: string; code: string; name: string; actorId?: string }): Promise<{ id: string; code: string; name: string; tenantId: string; status: string }> {
    return this.options.db.withEntityManager(async (em) => {
      const existing = await em.findOne(WorkspaceEntity, { tenantId: input.tenantId, code: input.code } as never)
      if (existing) throw new ConflictError(undefined, { field: 'code' })
      const workspace = em.create(WorkspaceEntity, {
        tenantId: input.tenantId,
        code: input.code,
        name: input.name,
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
