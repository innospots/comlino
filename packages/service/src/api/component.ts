import type { Context } from 'cordis'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { ApiRegistry } from './index.js'

declare module 'cordis' {
  interface Context {
    api: ApiRegistry
  }
}

/** Options for the API registry component. */
export interface ApiComponentOptions {
  /** Optional hook to register routes during component startup. */
  configure?: (api: ApiRegistry, ctx: Context) => void | Promise<void>
}

/** Provides `ctx.api`; business components register their routes through it. */
export function apiComponent(options: ApiComponentOptions = {}): ComlinoComponentDefinition {
  return {
    id: 'service.api',
    provides: ['api'],
    async apply(ctx) {
      const registry = new ApiRegistry()
      const dispose = ctx.provide('api', registry)
      try {
        if (options.configure) await options.configure(registry, ctx)
      } catch (error) {
        dispose()
        throw error
      }
      return () => dispose()
    }
  }
}
