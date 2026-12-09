import type { ProjectModel } from '../domain/model/project.model.js'
import type { ProjectVo } from '../domain/vo/project.vo.js'

/** Domain model -> transport view. Pure; no I/O. */
export function toProjectVo(model: ProjectModel): ProjectVo {
  return {
    id: model.id,
    code: model.code,
    name: model.name,
    status: model.status
  }
}
