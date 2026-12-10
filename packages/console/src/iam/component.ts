import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { IamService } from './service/iam.service.js'
import type { TenantService } from '../tenant/service/tenant.service.js'
import { getDb, getSnapshot } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'

declare module 'cordis' {
  interface Context {
    iam: IamService
  }
}

export function createIamComponent(options: ConsoleComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'console.iam',
    provides: ['iam'],
    inject: ['database', 'tenants', 'contributions'],
    apply(ctx) {
      const tenants = ctx.get('tenants') as TenantService
      const snapshot = getSnapshot(ctx, options.snapshot)
      const iam = new IamService({
        resourceAliases: options.resourceAliases,
        resources: new Set(snapshot.resources.map(({ code }) => code)),
        applicationId: options.applicationId,
        realm: options.realm,
        ...(options.scopePolicy ? { scopePolicy: options.scopePolicy } : {}),
        db: getDb(ctx),
        entities: options.entities.iam,
        membership: { findActive: (userId, tenantId) => tenants.findActiveMembership(userId, tenantId) }
      })

      return ctx.provide('iam', iam)
    }
  }
}
