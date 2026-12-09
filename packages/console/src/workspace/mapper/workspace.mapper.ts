import type { WorkspaceModel } from '../domain/model/workspace.model.js'
import type { WorkspaceVo } from '../domain/vo/workspace.vo.js'

/** Domain model -> transport view. Pure; no I/O. */
export function toWorkspaceVo(model: WorkspaceModel): WorkspaceVo {
  return {
    id: model.id,
    code: model.code,
    name: model.name,
    status: model.status
  }
}
