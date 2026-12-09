import type { ApiRegistry } from '@comlino/service'
import type { WorkspaceService } from '../service/workspace.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { WORKSPACE_CREATE_SCHEMA } from '../domain/request/workspace.schema.js'
import { toWorkspaceVo } from '../mapper/workspace.mapper.js'

/** One route: `workspace.workspaces.create`. */
export function registerCreateWorkspaceEndpoint(api: ApiRegistry, workspaces: WorkspaceService): void {
  api.register({
    id: 'workspace.workspaces.create',
    method: 'POST',
    path: '/api/workspaces',
    access: { type: 'resource', resource: 'workspace.workspace:create', scope: 'tenant' },
    successStatus: 201,
    schema: { body: WORKSPACE_CREATE_SCHEMA },
    handler: async (request) => {
      const body = request.body as { code: string; name: string }
      const model = await workspaces.create(authorizationOf(request), body)
      return toWorkspaceVo(model)
    }
  })
}
