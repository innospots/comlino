import type { ProjectEntity } from '../entity/project.entity.js'
import type { ProjectModel } from '../model/project.model.js'

/** Entity -> domain model. Pure; no I/O. */
export function toProjectModel(entity: ProjectEntity): ProjectModel {
  return {
    id: entity.projectId,
    code: entity.code,
    name: entity.name,
    tenantId: entity.tenantId,
    workspaceId: entity.workspaceId,
    status: entity.status
  }
}
