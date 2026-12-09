import type { ApiRegistry } from '@comlino/service'
import type { ProjectService } from '../service/project.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { PROJECT_CREATE_SCHEMA } from '../domain/request/project.schema.js'
import { toProjectVo } from '../mapper/project.mapper.js'

/** One route: `project.projects.create`. */
export function registerCreateProjectEndpoint(api: ApiRegistry, projects: ProjectService): void {
  api.register({
    id: 'project.projects.create',
    method: 'POST',
    path: '/api/workspaces/:workspaceId/projects',
    access: { type: 'resource', resource: 'project.project:create', scope: 'workspace' },
    successStatus: 201,
    schema: { body: PROJECT_CREATE_SCHEMA },
    handler: async (request) => {
      const body = request.body as { code: string; name: string }
      const model = await projects.create(authorizationOf(request), body)
      return toProjectVo(model)
    }
  })
}
