import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { IamService } from '../iam/service/iam.service.js'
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
    inject: ['database', 'contributions'],
    apply(ctx) {
      const snapshot = getSnapshot(ctx, options.snapshot)
      const db = getDb(ctx)
      const tenants = new TenantService({
        applicationId: options.applicationId,
        db,
        initializer: options.tenantInitializer ?? (options.realm === 'portal'
          ? createOwnerInitializer(snapshot, options.applicationId, options.entities.iam, db)
          : undefined),
        onAuthorizationChanged: () => (ctx.get('iam') as IamService | undefined)?.invalidate()
      })
      return ctx.provide('tenants', tenants)
    }
  }
}
