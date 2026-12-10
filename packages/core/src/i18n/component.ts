import { I18nService } from './index.js'
import { defaultMessages } from './defaults.js'
import type { ContributionSnapshot } from '../runtime/contributions.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'
import type { CoreComponentOptions } from '../runtime/core-components.js'

export function i18nComponent(options: Pick<CoreComponentOptions, 'config' | 'supportedLocales'>, snapshot: ContributionSnapshot): ComlinoComponentDefinition {
  const { config } = options
  return {
    id: 'core.i18n',
    provides: ['i18n'],
    inject: ['config', 'logging'],
    async apply(ctx) {
      const supported = options.supportedLocales ?? [config.config.application.defaultLocale, 'en-US']
      const i18n = new I18nService(ctx, {
        defaultLocale: config.config.application.defaultLocale,
        supportedLocales: [...new Set(supported)],
        timezone: config.config.application.timezone
      })
      for (const [locale, messages] of Object.entries(defaultMessages)) {
        if (!i18n.has(Object.keys(messages)[0] ?? '', locale)) {
          i18n.addMessages(locale, messages, 'framework')
        }
      }
      for (const contribution of snapshot.messages) {
        if (contribution.messages) {
          for (const [locale, messages] of Object.entries(contribution.messages)) {
            i18n.addMessages(locale, messages, contribution.owner.extensionId)
          }
        }
        if (contribution.directory) {
          await i18n.loadDirectory(contribution.directory, contribution.owner.extensionId)
        }
      }
      const missing = i18n.checkStatusMessages(snapshot.statusCodes.map((entry) => entry.status))
      if (missing.length > 0) {
        throw new Error(`Missing default-locale messages for status codes: ${missing.join(', ')}`)
      }
    }
  }
}
