import type { PreferenceEntity } from '../entity/preference.entity.js'
import type { PreferenceModel } from '../model/preference.model.js'

/** Entity -> domain model. Shared by portal and admin adapters. */
export function preferenceToModel(entity: PreferenceEntity): PreferenceModel {
  return {
    displayName: entity.displayName,
    locale: entity.locale,
    timezone: entity.timezone
  }
}
