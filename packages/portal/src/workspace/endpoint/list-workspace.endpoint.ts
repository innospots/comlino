import type { ApiRegistry } from '@comlino/service'
import type { WorkspaceService } from '@comlino/console'
import { authorizationOf } from '../../request-context.js'
import { toWorkspaceVo } from '@comlino/console'

/** One route: `workspace.workspaces.list`. */
export function registerListWorkspaceEndpoint(api: ApiRegistry, workspaces: WorkspaceService): void {
  api.register({
    id: 'workspace.workspaces.list',
    method: 'GET',
    path: '/api/workspaces',
    access: { type: 'resource', resource: 'workspace.workspace:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const models = await workspaces.list(authorizationOf(request))
      return models.map(toWorkspaceVo)
    }
  })
}
