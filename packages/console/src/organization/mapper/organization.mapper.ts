import type { OrganizationModel } from '../domain/model/organization.model.js'
import type { OrganizationVo } from '../domain/vo/organization.vo.js'

/** Domain model -> transport view. Pure; no I/O. */
export function toOrganizationVo(model: OrganizationModel): OrganizationVo {
  return {
    id: model.id,
    ...(model.parentId !== undefined ? { parentId: model.parentId } : {}),
    code: model.code,
    name: model.name,
    status: model.status
  }
}
