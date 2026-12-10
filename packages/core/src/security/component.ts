import { SecurityService, type SecurityOptions } from './index.js'
import type { ComlinoComponentDefinition } from '../runtime/component-definition.js'

export function securityComponent(securityOptions: SecurityOptions | undefined): ComlinoComponentDefinition {
  return {
    id: 'core.security',
    provides: ['security', 'secrets'],
    inject: ['config'],
    apply(ctx) {
      if (!securityOptions) {
        throw new Error('Security configuration is required to start the security component')
      }
      const security = new SecurityService(ctx, securityOptions)
      const disposeSecrets = ctx.provide('secrets', security.secrets)
      return () => disposeSecrets()
    }
  }
}
