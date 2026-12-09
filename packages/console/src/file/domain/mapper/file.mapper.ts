import type { FileRecord } from '../entity/file.entity.js'
import type { FileModel } from '../model/file.model.js'

/** Entity -> domain model. Pure; no I/O. */
export function toFileModel(record: FileRecord): FileModel {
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
