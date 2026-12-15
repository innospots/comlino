import type { ApiRegistry } from '@comlino/service'
import type { ProjectService } from '@comlino/console'
import { assertWorkspace, authorizationOf } from '../../request-context.js'
import { toProjectVo } from '@comlino/console'

/** One route: `project.projects.list`. */
export function registerListProjectEndpoint(api: ApiRegistry, projects: ProjectService): void {
  api.register({
    id: 'project.projects.list',
    method: 'GET',
    path: '/api/workspaces/:workspaceId/projects',
    access: { type: 'resource', resource: 'project.project:list', scope: 'workspace' },
    dataScope: { require: 'workspace' },
    handler: async (request) => {
      assertWorkspace(request.context, (request.params as { workspaceId: string }).workspaceId)
      const models = await projects.list(authorizationOf(request))
      return models.map(toProjectVo)
    }
  })
}
