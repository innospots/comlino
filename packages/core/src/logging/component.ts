import { LoggingService } from './index.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'
import type { CoreComponentOptions } from '../runtime/core-components.js'

export function loggingComponent(options: Pick<CoreComponentOptions, 'config' | 'logging' | 'applicationId' | 'realm'>): ComlinoComponentDefinition {
  const { config } = options
  return {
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
  }
}
