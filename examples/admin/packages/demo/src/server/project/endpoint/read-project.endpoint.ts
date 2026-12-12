import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { DemoProjectService } from '../service/demo-project.service.js'
import type { DemoProjectDetailParams } from '../domain/request/project-detail.params.js'
import { DEMO_PROJECT_DETAIL_SCHEMA } from '../domain/request/project-detail.schema.js'
import { toDemoProjectDetailVo } from '../mapper/project.mapper.js'
import { DEMO_PROJECT_API, DEMO_PROJECT_READ } from '../project.constants.js'
import { requireAuthorization } from '../../shared/request-authorization.js'

/** Read one demo project, including its milestones. */
export function registerReadDemoProjectEndpoint(
  context: Context,
  projects: DemoProjectService
): void {
  const api = context.get('api') as ApiRegistry

  api.register({
    id: 'example.admin.demo.projects.read',
    method: 'GET',
    summary: 'Read a demo project',
    tags: ['demo/projects'],
    path: `${DEMO_PROJECT_API}/:projectId`,
    access: { type: 'resource', resource: DEMO_PROJECT_READ, scope: 'system' },
    schema: { params: DEMO_PROJECT_DETAIL_SCHEMA },
    handler: (request) => {
      requireAuthorization(request)
      const params = request.params as DemoProjectDetailParams
      return toDemoProjectDetailVo(projects.get(params.projectId))
    }
  })
}
