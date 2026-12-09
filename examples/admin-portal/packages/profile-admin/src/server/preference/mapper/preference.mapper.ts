import type { PreferenceAdminModel } from '@example/profile-core'
import type { AdminPreferenceVo } from '../domain/vo/admin-preference.vo.js'

/** Admin read model -> admin VO. Portal has a different VO and mapper. */
export function toAdminPreferenceVo(model: PreferenceAdminModel): AdminPreferenceVo {
  return {
    tenantId: model.tenantId,
    principalId: model.principalId,
    displayName: model.displayName,
    locale: model.locale,
    timezone: model.timezone,
    updatedAt: model.updatedAt.toISOString()
  }
}
