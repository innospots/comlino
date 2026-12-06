/**
 * Cordis Context module augmentation and framework lifecycle events.
 *
 * Lists the service keys available to components and the typed application events.
 */
import { Context } from 'cordis'
import type { Realm } from '@comlino/base'
import type { ConfigService } from '../config/index.js'
import type { LoggingService } from '../logging/index.js'
import type { I18nService } from '../i18n/index.js'
import type { SecurityService, SecretService } from '../security/index.js'
import type { CacheService } from '../cache/index.js'
import type { StorageService } from '../storage/index.js'
import type { SchedulerService } from '../scheduler/index.js'
import type { CordisEventBus } from '../events/index.js'
import type { DatabaseService } from '../database/service.js'
import type { ReadinessService } from './readiness.js'
import type { ContributionSnapshot } from './contributions.js'

declare module 'cordis' {
  interface Context {
    config: ConfigService
    logging: LoggingService
    i18n: I18nService
    security: SecurityService
    /** Convenience alias for `ctx.security.secrets`. */
    secrets: SecretService
    cache: CacheService
    storage: StorageService
    scheduler: SchedulerService
    domainEvents: CordisEventBus
    readiness: ReadinessService
    database: DatabaseService
    /** Frozen start-phase catalog for this application target. */
    contributions: ContributionSnapshot
    /** Application marker used by components for lifecycle access. */
    comlino: {
      readonly applicationId: string
      readonly realm: Realm
      readonly target: Realm
      readonly phase: string
    }
  }

  interface Events {
    'comlino/starting'(): void
    'comlino/ready'(): void
    'comlino/draining'(): void
    'comlino/stopped'(): void
    'comlino/error'(error: unknown): void
  }
}

export { Context }
