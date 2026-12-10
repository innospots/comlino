import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { TenantProfileService } from './service/tenant-profile.service.js'
import { getDb } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'

declare module 'cordis' {
  interface Context {
    tenantProfiles: TenantProfileService
  }
}

export function createTenantProfileComponent(options: ConsoleComponentOptions): ComlinoComponentDefinition {
  return {
    id: 'console.tenant-profile',
    provides: ['tenantProfiles'],
    inject: ['database'],
    apply(ctx) {
      const profiles = new TenantProfileService({ applicationId: options.applicationId, db: getDb(ctx) })

      return ctx.provide('tenantProfiles', profiles)
    }
  }
}
