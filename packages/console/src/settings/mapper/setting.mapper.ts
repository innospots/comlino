import type { SettingModel } from '../domain/model/setting.model.js'
import type { SettingVo } from '../domain/vo/setting.vo.js'

/** Domain model -> transport view. Pure; no I/O. */
export function toSettingVo(model: SettingModel): SettingVo {
  return {
    key: model.key,
    type: model.type,
    labelKey: model.labelKey,
    scope: model.scope,
    value: model.value,
    source: model.source,
    secret: model.secret
  }
}
