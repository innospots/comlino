/** Compose the standard technical Cordis components. */
import type { Realm } from '@comlino/base'
import type { ConfigService } from '../config/index.js'
import type { LoggingOptions } from '../logging/index.js'
import type { SecurityOptions } from '../security/index.js'
import type { SchedulerLease } from '../scheduler/index.js'
import { databaseComponent, type DatabaseComponentOptions } from '../database/component.js'
import type { ComlinoComponentDefinition } from './component-definition.js'
import type { ContributionSnapshot } from './contributions.js'
import { loggingComponent } from '../logging/component.js'
import { i18nComponent } from '../i18n/component.js'
import { securityComponent } from '../security/component.js'
import { cacheComponent } from '../cache/component.js'
import { storageComponent } from '../storage/component.js'
import { eventsComponent } from '../events/component.js'
import { schedulerComponent } from '../scheduler/component.js'

export type { ComlinoComponentDefinition } from './component-definition.js'

/** Options for standard technical components. */
export interface CoreComponentOptions {
  config: ConfigService
  applicationId: string
  realm: Realm
  target: Realm
  logging?: LoggingOptions
  supportedLocales?: string[]
  security?: SecurityOptions
  storageRoot?: string
  cache?: { maxEntries?: number }
  scheduler?: { lease?: SchedulerLease }
  database?: Omit<DatabaseComponentOptions, 'config' | 'snapshot'> | false
}

/** Build the standard technical components. Optional capabilities are only
 * installed when their configuration/service is present. */
export function createCoreComponents(options: CoreComponentOptions, snapshot: ContributionSnapshot): ComlinoComponentDefinition[] {
  const { config } = options
  const configuredSecurity = config.config.security
  const securityOptions =
    options.security ??
    (configuredSecurity?.keyProvider.type === 'environment'
      ? {
          keyProvider: {
            type: 'environment' as const,
            reference: configuredSecurity.keyProvider.reference
          },
          authKeyRef: configuredSecurity.authKeyRef
        }
      : undefined)
  if (!securityOptions && configuredSecurity) {
    throw new Error(
      `Configured security.keyProvider type "${configuredSecurity.keyProvider.type}" ` +
        'is not wired yet; pass core.security with an explicit provider'
    )
  }
  const components = [
    loggingComponent(options),
    i18nComponent(options, snapshot),
    securityComponent(securityOptions),
    cacheComponent(options.cache),
    storageComponent(options.storageRoot ?? `${config.dataDir}/storage`),
    eventsComponent(),
    schedulerComponent(options.scheduler),
  ]

  if (config.config.database && options.database !== false) {
    components.push(
      databaseComponent({
        ...(options.database ?? {}),
        config,
        snapshot
      })
    )
  }
  return components
}
