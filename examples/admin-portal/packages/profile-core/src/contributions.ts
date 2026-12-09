import type { ContributionRegistrar } from '@comlino/core/runtime'
import { ContactEntity } from './domains/contact/index.js'
import { PreferenceEntity } from './domains/preference/index.js'

/**
 * Core declarations: entities, migrations and domain messages. No resources,
 * endpoints or pages; those belong to the portal/admin packages.
 */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([PreferenceEntity, ContactEntity])
  registrar.migrations('./migrations')
  registrar.messages('example.profile', './resources/i18n')
}
