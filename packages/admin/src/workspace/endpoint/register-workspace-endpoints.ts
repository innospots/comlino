import { registerWorkspaceMemberEndpoints } from './register-workspace-member-endpoints.js'
import type { ApiRegistry } from '@comlino/service'
import type { WorkspaceService } from '@comlino/console'
import { registerListWorkspaceEndpoint } from './list-workspace.endpoint.js'
import { registerCreateWorkspaceEndpoint } from './create-workspace.endpoint.js'

/** Registers every `workspace` route. Components call only this aggregator. */
export function registerWorkspaceEndpoints(api: ApiRegistry, workspaces: WorkspaceService): void {
  registerListWorkspaceEndpoint(api, workspaces)
  registerCreateWorkspaceEndpoint(api, workspaces)
  registerWorkspaceMemberEndpoints(api, workspaces)
}
