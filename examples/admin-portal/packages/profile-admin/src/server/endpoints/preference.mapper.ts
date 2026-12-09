import type { PreferenceEntity } from '@example/profile-core'
import type { AdminPreferenceVo } from './preference.vo.js'

/** Entity -> admin VO. Portal has a different VO and mapper. */
export function toAdminPreferenceVo(entity: PreferenceEntity): AdminPreferenceVo {
  return {
    tenantId: entity.tenantId,
    principalId: entity.principalId,
    displayName: entity.displayName,
    locale: entity.locale,
    timezone: entity.timezone,
    updatedAt: entity.updatedAt.toISOString()
  }
}
