/**
 * Factory for standard technical Cordis components.
 *
 * Optional capabilities are installed only when their configuration exists; the
 * database component receives the frozen entity snapshot.
 */
import type { Context } from 'cordis'
import type { Realm } from '@comlino/base'
import type { ConfigService } from '../config/index.js'
import { LoggingService, type LoggingOptions } from '../logging/index.js'
import { I18nService } from '../i18n/index.js'
import { defaultMessages } from '../i18n/defaults.js'
import { SecurityService, type SecurityOptions } from '../security/index.js'
import { CacheService } from '../cache/index.js'
import { LocalStorageProvider, StorageService } from '../storage/index.js'
import { SchedulerService, type SchedulerLease } from '../scheduler/index.js'
import { CordisEventBus } from '../events/index.js'
import { databaseComponent, type DatabaseComponentOptions } from '../database/component.js'
import type { ContributionSnapshot } from './contributions.js'

/** Framework component definition with id/targets/inject/provides/apply. */
export interface ComlinoComponentDefinition {
  /** Unique component id, used for diagnostics and ordering. */
  id: string
  version?: string
  targets?: ReadonlyArray<Realm>
  /** Service keys this component provides. */
  provides?: ReadonlyArray<string>
  /** Required service keys; Cordis resolves them and waits. */
  inject?: ReadonlyArray<string>
  config?: unknown
  /** Lower runs earlier; HTTP listeners should use a high priority. */
  priority?: number
  apply: (
    ctx: Context,
    runtime: { applicationId: string; realm: Realm; target: Realm },
    config?: unknown
  ) => void | (() => void | Promise<void>) | Promise<void | (() => void | Promise<void>)>
}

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
  const components: ComlinoComponentDefinition[] = [
    {
      id: 'core.logging',
      provides: ['logging'],
      apply(ctx) {
        const logging = new LoggingService(ctx, {
          ...options.logging,
          level: options.logging?.level ?? config.config.logging.level,
          format: options.logging?.format ?? config.config.logging.format,
          redact: options.logging?.redact ?? config.config.logging.redact,
          applicationId: options.applicationId,
          realm: options.realm
        })
        return () => logging.flush()
      }
    },
    {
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
    },
    {
      id: 'core.security',
      provides: ['security', 'secrets'],
      inject: ['config'],
      apply(ctx) {
        if (!securityOptions) {
          throw new Error('Security configuration is required to start the security component')
        }
        const security = new SecurityService(ctx, securityOptions)
        const disposeSecrets = ctx.provide('secrets', security.secrets)
        return () => disposeSecrets()
      }
    },
    {
      id: 'core.cache',
      provides: ['cache'],
      apply(ctx) {
        new CacheService(ctx, options.cache)
      }
    },
    {
      id: 'core.storage',
      provides: ['storage'],
      apply(ctx) {
        const root = options.storageRoot ?? `${config.dataDir}/storage`
        new StorageService(ctx, new LocalStorageProvider(root))
      }
    },
    {
      id: 'core.events',
      provides: ['domainEvents'],
      apply(ctx) {
        const bus = new CordisEventBus()
        const dispose = ctx.provide('domainEvents', bus)
        return async () => {
          await bus.drain()
          bus.clear()
          dispose()
        }
      }
    },
    {
      id: 'core.scheduler',
      provides: ['scheduler'],
      apply(ctx) {
        const scheduler = new SchedulerService(ctx, options.scheduler)
        return () => scheduler.stop()
      }
    }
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
