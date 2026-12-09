import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '../service/iam.service.js'
import { tenantOf, queryOf } from '../../shared/request-context.js'

/** One route: `iam.roles.list`. Domain rules live in the service; this only maps transport. */
export function registerListRoleEndpoint(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.list',
    method: 'GET',
    path: '/api/iam/roles',
    access: { type: 'resource', resource: 'iam.role:list', scope: 'tenant' },
    handler: (request) => iam.listRoles(tenantOf(request.context) ?? queryOf(request).tenantId as string | undefined)
  })
}
