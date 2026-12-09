import type { ProjectTaskModel } from '../domain/model/project-task.model.js'
import type { ProjectTaskVo } from '../domain/vo/project-task.vo.js'

/** Domain model -> module transport view. */
export function toProjectTaskVo(model: ProjectTaskModel): ProjectTaskVo {
  return {
    id: model.id,
    title: model.title,
    detail: model.detail,
    status: model.status,
    createdAt: model.createdAt
  }
}
