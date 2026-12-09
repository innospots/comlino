/**
 * File upload/download/list/delete coordination.
 *
 * Object keys are framework generated and scoped by application/realm/tenant;
 * metadata is isolated by the exact authorization scope. A failed metadata write
 * removes the stored object so a retry cannot leave orphans.
 */
import { randomUUID } from 'node:crypto'
import {
  AuthorizationError,
  BusinessError,
  NotFoundError,
  scopeKey as scopeKeyOf,
  type AuthorizationContext,
  type PageQuery,
  type PageResult
} from '@comlino/base'
import type { StorageService } from '@comlino/core/storage'
import { toFileModel } from '../domain/mapper/file.mapper.js'
import type { FileModel } from '../domain/model/file.model.js'
import type { FileRepository } from '../repository/file.repository.js'
import { ConsoleCodes } from '../../contracts.js'

/** Dependencies and optional size limit for file operations. */
export interface FileServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal' | 'standalone'
  storage: StorageService
  repository: FileRepository
  maxBytes?: number | (() => number | Promise<number>)
}

const UPLOAD = 'cm.file:upload'
const DOWNLOAD = 'cm.file:download'
const DELETE = 'cm.file:delete'
const LIST = 'cm.file:list'
const DEFAULT_LIMIT = 512 * 1024 * 1024

/**
 * File metadata + storage coordination. Uploads are authorized before any bytes
 * are written, and the object is removed when the metadata write fails.
 */
export class FileService {
  constructor(private readonly options: FileServiceOptions) {}

  /** Authorize and store a file, then persist metadata. */
  async upload(
    authorization: AuthorizationContext,
    source: Buffer | AsyncIterable<Uint8Array>,
    meta: { name: string; mime?: string }
  ): Promise<FileModel> {
    this.assertResource(authorization, UPLOAD)
    if (!meta.name?.trim()) throw new AuthorizationError(undefined, { reason: 'file name required' })

    const scope = this.scopeOf(authorization)
    const tenantId = 'tenantId' in authorization.scope ? authorization.scope.tenantId : ''
    const objectKey = `${this.options.applicationId}/${this.options.realm}/${tenantId || 'shared'}/${randomUUID()}`
    const limit =
      typeof this.options.maxBytes === 'function'
        ? await this.options.maxBytes()
        : (this.options.maxBytes ?? DEFAULT_LIMIT)

    let stored
    try {
      stored = await this.options.storage.put(this.limitSource(source, limit), objectKey, {
        contentType: meta.mime
      })
    } catch (error) {
      if (/size limit/i.test((error as Error).message)) throw new BusinessError(ConsoleCodes.FILE_TOO_LARGE)
      throw error
    }
    if (stored.size > limit) {
      await this.options.storage.delete(objectKey)
      throw new BusinessError(ConsoleCodes.FILE_TOO_LARGE)
    }

    try {
      const record = await this.options.repository.insert(scope, {
        tenantId,
        ownerId: authorization.principal.id,
        objectKey,
        name: meta.name.trim(),
        mime: meta.mime ?? 'application/octet-stream',
        size: stored.size,
        digest: stored.digest,
        actorId: authorization.principal.id
      })
      return toFileModel(record)
    } catch (error) {
      // Metadata failed after the object exists: remove it rather than leak bytes
      // that no row can ever reference.
      await this.options.storage.delete(objectKey).catch(() => undefined)
      throw error
    }
  }

  /** Authorize and open a scoped file stream. */
  async download(
    authorization: AuthorizationContext,
    fileId: string
  ): Promise<{ stream: NodeJS.ReadableStream; file: FileModel }> {
    this.assertResource(authorization, DOWNLOAD)
    const record = await this.requireFile(authorization, fileId)
    const result = await this.options.storage.get(record.objectKey)
    return { stream: result.stream, file: toFileModel(record) }
  }

  /** Soft-delete metadata and remove the stored object. */
  async delete(authorization: AuthorizationContext, fileId: string): Promise<void> {
    this.assertResource(authorization, DELETE)
    const record = await this.requireFile(authorization, fileId)
    await this.options.repository.softDelete(this.scopeOf(authorization), fileId, authorization.principal.id)
    await this.options.storage.delete(record.objectKey).catch(() => undefined)
  }

  /** List active files in the authorization scope. */
  async list(
    authorization: AuthorizationContext,
    query: Partial<PageQuery> = {}
  ): Promise<PageResult<FileModel>> {
    this.assertResource(authorization, LIST)
    const page = await this.options.repository.list(this.scopeOf(authorization), query)
    return {
      items: page.items.map(toFileModel),
      total: page.total,
      page: page.page,
      pageSize: page.pageSize
    }
  }

  private async requireFile(authorization: AuthorizationContext, fileId: string) {
    const record = await this.options.repository.findActive(this.scopeOf(authorization), fileId)
    // A file in another scope is indistinguishable from a missing one, so an id
    // cannot be probed across tenants.
    if (!record) throw new NotFoundError()
    return record
  }

  private limitSource(
    source: Buffer | AsyncIterable<Uint8Array>,
    limit: number
  ): Buffer | AsyncIterable<Uint8Array> {
    if (Buffer.isBuffer(source)) {
      if (source.length > limit) throw new BusinessError(ConsoleCodes.FILE_TOO_LARGE)
      return source
    }
    return (async function* () {
      let size = 0
      for await (const chunk of source) {
        size += chunk.length
        if (size > limit) throw new BusinessError(ConsoleCodes.FILE_TOO_LARGE)
        yield chunk
      }
    })()
  }

  private assertResource(authorization: AuthorizationContext, resource: string): void {
    if (!authorization || authorization.resource !== resource) {
      throw new AuthorizationError(undefined, { reason: 'file resource mismatch' })
    }
  }

  private scopeOf(authorization: AuthorizationContext): { scopeKey: string } {
    return { scopeKey: scopeKeyOf(authorization.scope) }
  }
}
