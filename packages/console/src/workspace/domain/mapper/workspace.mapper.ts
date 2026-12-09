import type { WorkspaceEntity } from '../entity/workspace.entity.js'
import type { WorkspaceModel } from '../model/workspace.model.js'

/** Entity -> domain model. Pure; no I/O. */
export function toWorkspaceModel(entity: WorkspaceEntity): WorkspaceModel {
  return {
    id: entity.workspaceId,
    code: entity.code,
    name: entity.name,
    tenantId: entity.tenantId,
    status: entity.status
  }
}
