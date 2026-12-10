import { CordisEventBus } from './index.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'

export function eventsComponent(): ComlinoComponentDefinition {
  return {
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
  }
}
