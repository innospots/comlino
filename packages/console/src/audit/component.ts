import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { AuditService } from './service/audit.service.js'
import { getDb } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'

declare module 'cordis' {
  interface Context {
    audit: AuditService
  }
}

export function createAuditComponent(options: ConsoleComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'console.audit',
    provides: ['audit'],
    inject: ['database'],
    apply(ctx) {
      const audit = new AuditService({
        entities: options.entities.audit,
        applicationId: options.applicationId,
        realm: options.realm,
        db: getDb(ctx)
      })

      return ctx.provide('audit', audit)
    }
  }
}
