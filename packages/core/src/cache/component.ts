import { CacheService } from './index.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'

export function cacheComponent(options?: { maxEntries?: number }): ComlinoComponentDefinition {
  return {
    id: 'core.cache',
    provides: ['cache'],
    apply(ctx) {
      new CacheService(ctx, options)
    }
  }
}
