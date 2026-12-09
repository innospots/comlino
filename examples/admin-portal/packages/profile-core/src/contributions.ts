import type { ContributionRegistrar } from '@comlino/core/runtime'
import { ContactCodes } from './contact/domain/status/contact.status.js'
import { ContactEntity } from './contact/domain/entity/contact.entity.js'
import { PreferenceCodes } from './preference/domain/status/preference.status.js'
import { PreferenceEntity } from './preference/domain/entity/preference.entity.js'

/**
 * Core declarations: entities, migrations and domain messages. No resources,
 * endpoints or pages; those belong to the portal/admin packages.
 */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([PreferenceEntity, ContactEntity])
  registrar.statusCodes([...Object.values(ContactCodes), ...Object.values(PreferenceCodes)])
  registrar.migrations('./migrations')
  registrar.messages('example.profile', './resources/i18n')
}
