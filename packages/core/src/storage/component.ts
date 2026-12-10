import { LocalStorageProvider, StorageService } from './index.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'

export function storageComponent(root: string): ComlinoComponentDefinition {
  return {
    id: 'core.storage',
    provides: ['storage'],
    apply(ctx) {
      new StorageService(ctx, new LocalStorageProvider(root))
    }
  }
}
