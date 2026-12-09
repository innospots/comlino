import type { PreferenceAdminModel } from '../model/preference.admin.model.js'
import type { PreferenceEntity } from '../entity/preference.entity.js'

/** Cross-tenant entity -> admin read model. */
export function preferenceToAdminModel(entity: PreferenceEntity): PreferenceAdminModel {
  return {
    tenantId: entity.tenantId,
    principalId: entity.principalId,
    displayName: entity.displayName,
    locale: entity.locale,
    timezone: entity.timezone,
    updatedAt: entity.updatedAt
  }
}
