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
      // Explicit system-scope database access must leave an audit trail.
      const db = getDb(ctx)
      db.setSystemAccessListener(async (event) => {
        await audit.record({
          actorId: event.actor.id,
          actorKind: event.actor.kind,
          action: 'SCOPE_SYSTEM_ACCESS',
          resource: 'database.system',
          scopeKey: 'system',
          code: 'OK',
          success: true,
          detail: { reason: event.reason }
        })
      })
      const dispose = ctx.provide('audit', audit)
      return () => {
        db.setSystemAccessListener(undefined)
        dispose()
      }
    }
  }
}
