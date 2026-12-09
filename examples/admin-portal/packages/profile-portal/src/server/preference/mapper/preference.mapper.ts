import type { PreferenceModel } from '@example/profile-core'
import type { PreferenceVo } from '../domain/vo/preference.vo.js'

/** Domain model -> portal VO. Admin has its own mapper and VO. */
export function toPreferenceVo(model: PreferenceModel): PreferenceVo {
  return {
    displayName: model.displayName,
    locale: model.locale,
    timezone: model.timezone
  }
}
