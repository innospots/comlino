import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { IamService } from '../iam/service/iam.service.js'
import type { AuditService } from '../audit/service/audit.service.js'
import { TenantService } from './service/tenant.service.js'
import { createOwnerInitializer } from './service/tenant.initializer.js'
import { getDb, getSnapshot } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'
import type { ResolvedConsoleCapabilities } from '../capabilities.js'

declare module 'cordis' {
  interface Context {
    tenants: TenantService
  }
}

export function createTenantsComponent(options: ConsoleComponentOptions, capabilities: ResolvedConsoleCapabilities): ComlinoComponentDefinition {
  return {
    id: 'console.tenants',
    provides: ['tenants'],
    inject: ['database', 'contributions', 'audit'],
    apply(ctx) {
      const snapshot = getSnapshot(ctx, options.snapshot)
      const db = getDb(ctx)
      const audit = ctx.get('audit') as AuditService
      const tenants = new TenantService({
        applicationId: options.applicationId,
        db,
        initializer: options.tenantInitializer ?? (options.realm === 'portal'
          ? createOwnerInitializer(snapshot, options.applicationId, options.entities.iam, db)
          : undefined),
        onAuthorizationChanged: () => (ctx.get('iam') as IamService | undefined)?.invalidate(),
        onAudit: (event) => audit.record({
          action: event.action,
          actorId: event.actorId ?? 'system',
          resource: 'tenant.tenant',
          ...(event.tenantId !== undefined ? { targetId: event.tenantId } : {}),
          scopeKey: event.tenantId !== undefined ? `tenant:${event.tenantId}` : 'system',
          ...(event.tenantId !== undefined ? { tenantId: event.tenantId } : {}),
          code: event.code,
          success: event.success
        })
      })
      return ctx.provide('tenants', tenants)
    }
  }
}
