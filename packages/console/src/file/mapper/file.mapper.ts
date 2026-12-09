import type { FileModel } from '../domain/model/file.model.js'
import type { FileVo } from '../domain/vo/file.vo.js'

/** Domain model -> transport view. Pure; no I/O. */
export function toFileVo(model: FileModel): FileVo {
  return {
    id: model.id,
    name: model.name,
    mime: model.mime,
    size: model.size,
    digest: model.digest,
    status: model.status,
    createdAt: model.createdAt
  }
}
