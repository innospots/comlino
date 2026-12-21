import type { ApiRegistry } from '@comlino/service'
import { CREATE_USER_SCHEMA } from '../domain/request/identity.schema.js'
import type { AdminUserService, CreateAdminUserInput } from '../service/admin-user.service.js'

/** One route: `iam.users.create`. Domain rules live in the service; this only maps transport. */
export function registerCreateUserEndpoint(api: ApiRegistry, adminUsers: AdminUserService): void {
  api.register({
    id: 'iam.users.create',
    method: 'POST',
    path: '/api/iam/users',
    summary: 'Create an administrator user with optional role bindings',
    tags: ['admin/iam'],
    access: { type: 'resource', resource: 'admin.iam.user:create', scope: 'system' },
    audit: { action: 'iam.users.create', resource: 'admin.iam.user:create' },
    successStatus: 201,
    schema: { body: CREATE_USER_SCHEMA },
    handler: (request) =>
      adminUsers.createUser(request.context, request.body as CreateAdminUserInput)
  })
}
