import type { ApiRegistry } from '@comlino/service'
import type { WorkspaceService } from '@comlino/console'
import { authorizationOf } from '../../request-context.js'
import { WORKSPACE_CREATE_SCHEMA } from '../domain/request/workspace.schema.js'
import { toWorkspaceVo } from '@comlino/console'

/** One route: `workspace.workspaces.create`. */
export function registerCreateWorkspaceEndpoint(api: ApiRegistry, workspaces: WorkspaceService): void {
  api.register({
    id: 'workspace.workspaces.create',
    method: 'POST',
    path: '/api/workspaces',
    access: { type: 'resource', resource: 'workspace.workspace:create', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    successStatus: 201,
    schema: { body: WORKSPACE_CREATE_SCHEMA },
    handler: async (request) => {
      const body = request.body as { code: string; name: string }
      const model = await workspaces.create(authorizationOf(request), body)
      return toWorkspaceVo(model)
    }
  })
}
