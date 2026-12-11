import type { ApiRegistry } from '@comlino/service'
import { AuthorizationError, AuthCodes, NotFoundError } from '@comlino/base'
import type { TenantService } from '@comlino/console'
import { TENANT_CREATE_SCHEMA } from '../domain/request/tenant.schema.js'

/** One route: `tenant.tenants.create`. Domain rules live in the service; this only maps transport. */
export function registerCreateTenantEndpoint(api: ApiRegistry, tenants: TenantService, options: { allowCreate?: boolean } = {}): void {
  api.register({
    id: 'tenant.tenants.create',
    method: 'POST',
    path: '/api/tenants',
    access: { type: 'authenticated' },
    audit: { action: 'tenant.tenants.create', resource: 'tenant.tenant' },
    successStatus: 201,
    schema: { body: TENANT_CREATE_SCHEMA },
    handler: (request) => {
      if (options.allowCreate === false) throw new NotFoundError()
      if (request.context.principal.kind !== 'user') throw new AuthorizationError(AuthCodes.FORBIDDEN)
      const body = request.body as { name: string; code: string; type?: 'PERSONAL' | 'TEAM' | 'ORGANIZATION' | 'ENTERPRISE' | 'OTHER' }
      return tenants.create({ ...body, ownerUserId: request.context.principal.id, actorId: request.context.principal.id })
    }
  })
}
