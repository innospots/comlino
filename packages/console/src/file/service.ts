import { randomUUID } from 'node:crypto'
import {
  AuthorizationError,
  NotFoundError,
  normalizePageQuery,
  scopeKey as scopeKeyOf,
  type AuthorizationContext,
  type PageQuery,
  type PageResult
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { StorageService } from '@comlino/core/storage'
import { FileRecord } from './entity.js'

export interface FileServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal' | 'standalone'
  db: DatabaseService
  storage: StorageService
  maxBytes?: number
}

export interface FileView {
  id: string
  name: string
  mime: string
  size: number
  digest: string
  status: string
  createdAt: Date
}

/**
 * File metadata + storage coordination. Object keys are framework-generated;
 * original names are metadata only. Uploads are authorized before writing and
 * cleaned up if metadata persistence fails.
 */
export class FileService {
  constructor(
    private readonly options: FileServiceOptions
  ) {
  }

  async upload(
    authorization: AuthorizationContext,
    source: Buffer | AsyncIterable<Uint8Array>,
    meta: { name: string; mime?: string }
  ): Promise<FileView> {
    this.authorize(authorization, 'cm.file:upload')
    if (!meta.name?.trim()) throw new AuthorizationError(undefined, { reason: 'file name required' })
    const scope = authorization.scope
    const tenantId = 'tenantId' in scope ? scope.tenantId : ''
    const objectKey = `${this.options.applicationId}/${this.options.realm}/${tenantId || 'shared'}/${randomUUID()}`
    const stored = await this.options.storage.put(source, objectKey, { contentType: meta.mime })
    if (stored.size > (this.options.maxBytes ?? 512 * 1024 * 1024)) {
      await this.options.storage.delete(objectKey)
      throw new AuthorizationError(undefined, { reason: 'file too large' })
    }
    try {
      const record = await this.options.db.withEntityManager(async (em) => {
        const entity = em.create(FileRecord, {
          applicationId: this.options.applicationId,
          realm: this.options.realm,
          scopeKey: this.scopeKey(authorization),
          tenantId,
          ownerId: authorization.principal.id,
          objectKey,
          name: meta.name.trim(),
          mime: meta.mime ?? 'application/octet-stream',
          size: stored.size,
          digest: stored.digest,
          status: 'ACTIVE',
          createdBy: authorization.principal.id,
          updatedBy: authorization.principal.id
        } as never)
        em.persist(entity)
        await em.flush()
        return entity
      })
      return this.toView(record)
    } catch (error) {
      await this.options.storage.delete(objectKey).catch(() => undefined)
      throw error
    }
  }

  async download(authorization: AuthorizationContext, fileId: string): Promise<{ stream: NodeJS.ReadableStream; file: FileView }> {
    this.authorize(authorization, 'cm.file:download')
    const record = await this.requireFile(authorization, fileId)
    const result = await this.options.storage.get(record.objectKey)
    return { stream: result.stream, file: this.toView(record) }
  }

  async delete(authorization: AuthorizationContext, fileId: string): Promise<void> {
    this.authorize(authorization, 'cm.file:delete')
    const record = await this.requireFile(authorization, fileId)
    record.status = 'DELETED'
    record.updatedBy = authorization.principal.id
    await this.options.db.withEntityManager(async (em) => {
      const managed = await em.findOne(FileRecord, { fileId: record.fileId } as never)
      if (managed) {
        managed.status = 'DELETED'
        managed.updatedBy = authorization.principal.id
        await em.flush()
      }
    })
    await this.options.storage.delete(record.objectKey).catch(() => undefined)
  }

  async list(authorization: AuthorizationContext, query: Partial<PageQuery> = {}): Promise<PageResult<FileView>> {
    this.authorize(authorization, 'cm.file:list')
    const page = normalizePageQuery(query, {
      allowedSorts: ['createdAt', 'name', 'fileId'],
      defaultSort: [{ field: 'createdAt', direction: 'desc' }]
    })
    const where = {
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      scopeKey: this.scopeKey(authorization),
      status: 'ACTIVE'
    }
    const [items, total] = await this.options.db.withEntityManager((em) =>
      em.findAndCount(FileRecord, where as never, {
        limit: page.pageSize,
        offset: (page.page - 1) * page.pageSize,
        orderBy: Object.fromEntries(page.sort?.map((sort) => [sort.field, sort.direction]) ?? []) as never
      })
    )
    return { items: items.map((item) => this.toView(item)), total, page: page.page, pageSize: page.pageSize }
  }

  private async requireFile(authorization: AuthorizationContext, fileId: string): Promise<FileRecord> {
    const record = await this.options.db.withEntityManager((em) =>
      em.findOne(FileRecord, {
        fileId: fileId,
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        scopeKey: this.scopeKey(authorization),
        status: 'ACTIVE'
      } as never)
    )
    if (!record) throw new NotFoundError()
    return record
  }

  private authorize(authorization: AuthorizationContext, resource: string): void {
    if (!authorization || authorization.resource !== resource) {
      throw new AuthorizationError(undefined, { reason: 'file resource mismatch' })
    }
  }

  private scopeKey(authorization: AuthorizationContext): string {
    return scopeKeyOf(authorization.scope)
  }

  private toView(record: FileRecord): FileView {
    return {
      id: record.fileId,
      name: record.name,
      mime: record.mime,
      size: Number(record.size),
      digest: record.digest,
      status: record.status,
      createdAt: record.createdAt
    }
  }
}
