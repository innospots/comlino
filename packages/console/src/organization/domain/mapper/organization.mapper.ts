import type { OrganizationEntity } from '../entity/index.js'
import type { OrganizationModel } from '../model/organization.model.js'

/** Entity -> domain model. Pure; no I/O. */
export function toOrganizationModel(entity: OrganizationEntity): OrganizationModel {
  return {
    id: entity.organizationId,
    tenantId: entity.tenantId,
    ...(entity.parentId !== undefined ? { parentId: entity.parentId } : {}),
    code: entity.code,
    name: entity.name,
    status: entity.status
  }
}
