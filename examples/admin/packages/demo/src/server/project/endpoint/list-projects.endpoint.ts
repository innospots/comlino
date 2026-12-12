import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { DemoProjectService } from '../service/demo-project.service.js'
import type { DemoProjectListQuery } from '../domain/request/project-list.query.js'
import { DEMO_PROJECT_LIST_SCHEMA } from '../domain/request/project-list.schema.js'
import { toDemoProjectPageVo } from '../mapper/project.mapper.js'
import {
  DEFAULT_DEMO_PROJECT_PAGE_SIZE,
  DEMO_PROJECT_API,
  DEMO_PROJECT_LIST,
  MAX_DEMO_PROJECT_PAGE_SIZE
} from '../project.constants.js'
import { requireAuthorization } from '../../shared/request-authorization.js'

/** List the demo project fixtures with filtering and pagination. */
export function registerListDemoProjectsEndpoint(
  context: Context,
  projects: DemoProjectService
): void {
  const api = context.get('api') as ApiRegistry

  api.register({
    id: 'example.admin.demo.projects.list',
    method: 'GET',
    summary: 'List demo projects',
    tags: ['demo/projects'],
    path: DEMO_PROJECT_API,
    access: { type: 'resource', resource: DEMO_PROJECT_LIST, scope: 'system' },
    schema: { querystring: DEMO_PROJECT_LIST_SCHEMA },
    handler: (request) => {
      requireAuthorization(request)
      const query = (request.query ?? {}) as DemoProjectListQuery
      const page = Math.max(1, Number(query.page ?? 1))
      const pageSize = Math.min(
        MAX_DEMO_PROJECT_PAGE_SIZE,
        Math.max(1, Number(query.pageSize ?? DEFAULT_DEMO_PROJECT_PAGE_SIZE))
      )
      return toDemoProjectPageVo(
        projects.list({
          ...(query.status !== undefined ? { status: query.status } : {}),
          ...(query.keyword !== undefined ? { keyword: query.keyword } : {}),
          page,
          pageSize
        })
      )
    }
  })
}
