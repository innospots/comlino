import type { Context } from 'cordis'
import type { TenantService } from '@comlino/console'
import type { DatabaseService } from '@comlino/core/database'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { ApiRegistry } from '@comlino/service'
import { AdminOperationsService } from './service/operations.service.js'
import { registerOperationsEndpoints } from './endpoint/register-operations-endpoints.js'

export interface AdminOperationsOptions {
  applicationId: string
}

/** Build the Admin operations Cordis component. */
export function createAdminOperationsComponents(options: AdminOperationsOptions): ComlinoComponentDefinition[] {
  return [
    {
      id: 'admin.operations',
      provides: ['operations'],
      inject: ['database', 'tenants', 'api'],
      apply(ctx: Context) {
        const service = new AdminOperationsService({
          applicationId: options.applicationId,
          db: ctx.get('database') as DatabaseService,
          tenants: ctx.get('tenants') as TenantService
        })
        registerOperationsEndpoints(ctx.get('api') as ApiRegistry, service)
        return ctx.provide('operations', service)
      }
    }
  ]
}
