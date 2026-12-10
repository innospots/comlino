import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { DictionaryService } from './service/dictionary.service.js'
import { getDb, getSnapshot } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'

declare module 'cordis' {
  interface Context {
    dictionaries: DictionaryService
  }
}

export function createDictionariesComponent(options: ConsoleComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'console.dictionaries',
    provides: ['dictionaries'],
    inject: ['database', 'contributions'],
    async apply(ctx) {
      const dictionaries = new DictionaryService({
        applicationId: options.applicationId,
        db: getDb(ctx),
        snapshot: getSnapshot(ctx, options.snapshot)
      })
      await dictionaries.sync()

      return ctx.provide('dictionaries', dictionaries)
    }
  }
}
