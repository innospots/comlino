import { SchedulerService, type SchedulerLease } from './index.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'

export function schedulerComponent(options?: { lease?: SchedulerLease }): ComlinoComponentDefinition {
  return {
    id: 'core.scheduler',
    provides: ['scheduler'],
    apply(ctx) {
      const scheduler = new SchedulerService(ctx, options)
      return () => scheduler.stop()
    }
  }
}
