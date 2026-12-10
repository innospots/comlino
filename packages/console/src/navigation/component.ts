import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { NavigationService } from './service/navigation.service.js'
import { getDb, getSnapshot } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'

declare module 'cordis' {
  interface Context {
    navigation: NavigationService
  }
}

export function createNavigationComponent(options: ConsoleComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'console.navigation',
    provides: ['navigation'],
    inject: ['database', 'contributions'],
    async apply(ctx) {
      const navigation = new NavigationService({
        entity: options.entities.navigation,
        applicationId: options.applicationId,
        realm: options.realm,
        db: getDb(ctx),
        snapshot: getSnapshot(ctx, options.snapshot)
      })
      await navigation.sync()

      return ctx.provide('navigation', navigation)
    }
  }
}
