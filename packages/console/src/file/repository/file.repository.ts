import type { PageQuery, PageResult } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { normalizePageQuery } from '@comlino/base'
import { FileRecord } from '../domain/entity/file.entity.js'

/** Exact scope a file row lives in; a row is only reachable from the same scope. */
export interface FileScope {
  scopeKey: string
}

/**
 * File metadata persistence.
 *
 * This does **not** use `TenantRepository`: file rows are keyed by the exact
 * `scopeKey` of the request, which is stricter than a tenant filter. Widening to
 * `tenantId = …` would make a workspace-scoped file visible to the whole tenant,
 * so the scope key is applied verbatim and every query goes through it.
 */
export class FileRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly application: { applicationId: string; realm: 'admin' | 'portal' | 'standalone' }
  ) {}

  /** Active files in one scope, paged. */
  async list(scope: FileScope, query: Partial<PageQuery> = {}): Promise<PageResult<FileRecord>> {
    const page = normalizePageQuery(query, {
      allowedSorts: ['createdAt', 'name', 'fileId'],
      defaultSort: [{ field: 'createdAt', direction: 'desc' }]
    })
    const where = { ...this.identity(scope), status: 'ACTIVE' }
    const [items, total] = await this.db.withEntityManager((em) =>
      em.findAndCount(FileRecord, where as never, {
        limit: page.pageSize,
        offset: (page.page - 1) * page.pageSize,
        orderBy: Object.fromEntries(page.sort?.map((sort) => [sort.field, sort.direction]) ?? []) as never
      })
    )
    return { items, total, page: page.page, pageSize: page.pageSize }
  }

  /** One active file in the scope; `null` when absent (caller maps to 404). */
  async findActive(scope: FileScope, fileId: string): Promise<FileRecord | null> {
    return (await this.db.withEntityManager((em) =>
      em.findOne(FileRecord, { ...this.identity(scope), fileId, status: 'ACTIVE' } as never)
    )) as FileRecord | null
  }

  /** Persist a new row. */
  async insert(
    scope: FileScope,
    input: {
      tenantId: string
      ownerId: string
      objectKey: string
      name: string
      mime: string
      size: number
      digest: string
      actorId: string
    }
  ): Promise<FileRecord> {
    return (await this.db.withEntityManager(async (em) => {
      const entity = em.create(FileRecord, {
        applicationId: this.application.applicationId,
        realm: this.application.realm,
        scopeKey: scope.scopeKey,
        ...input,
        status: 'ACTIVE',
        createdBy: input.actorId,
        updatedBy: input.actorId
      } as never)
      em.persist(entity)
      await em.flush()
      return entity as FileRecord
    })) as FileRecord
  }

  /** Soft-delete a row inside the scope. */
  async softDelete(scope: FileScope, fileId: string, actorId: string): Promise<void> {
    await this.db.withEntityManager(async (em) => {
      const managed = await em.findOne(FileRecord, { ...this.identity(scope), fileId } as never)
      if (!managed) return
      managed.status = 'DELETED'
      managed.updatedBy = actorId
      await em.flush()
    })
  }

  private identity(scope: FileScope): Record<string, unknown> {
    return {
      applicationId: this.application.applicationId,
      realm: this.application.realm,
      scopeKey: scope.scopeKey
    }
  }
}
