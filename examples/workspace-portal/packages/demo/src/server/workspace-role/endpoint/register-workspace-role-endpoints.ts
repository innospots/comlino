import type { ApiRegistry } from '@comlino/service'
import type { WorkspaceRoleService } from '../service/workspace-role.service.js'
import { registerDeleteMemberRoleEndpoint } from './delete-member-role.endpoint.js'
import { registerListMemberRolesEndpoint } from './list-member-roles.endpoint.js'
import { registerSetMemberRoleEndpoint } from './set-member-role.endpoint.js'

export function registerWorkspaceRoleEndpoints(api: ApiRegistry, service: WorkspaceRoleService): void {
  registerListMemberRolesEndpoint(api, service)
  registerSetMemberRoleEndpoint(api, service)
  registerDeleteMemberRoleEndpoint(api, service)
}
