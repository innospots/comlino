import type { ApiRegistry } from '@comlino/service'
import type { ProjectService } from '../service/project.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { toProjectVo } from '../mapper/project.mapper.js'

/** One route: `project.projects.list`. */
export function registerListProjectEndpoint(api: ApiRegistry, projects: ProjectService): void {
  api.register({
    id: 'project.projects.list',
    method: 'GET',
    path: '/api/workspaces/:workspaceId/projects',
    access: { type: 'resource', resource: 'project.project:list', scope: 'workspace' },
    handler: async (request) => {
      const models = await projects.list(authorizationOf(request))
      return models.map(toProjectVo)
    }
  })
}
