import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { SettingsService } from './service/settings.service.js'
import { SettingRepository } from './repository/setting.repository.js'
import { getDb, getSnapshot } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'

declare module 'cordis' {
  interface Context {
    settings: SettingsService
  }
}

export function createSettingsComponent(options: ConsoleComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'console.settings',
    provides: ['settings'],
    inject: ['database', 'contributions'],
    apply(ctx) {
      const settings = new SettingsService({
        applicationId: options.applicationId,
        realm: options.realm,
        repository: new SettingRepository(getDb(ctx), {
          applicationId: options.applicationId,
          realm: options.realm
        }),
        snapshot: getSnapshot(ctx, options.snapshot)
      })

      return ctx.provide('settings', settings)
    }
  }
}
