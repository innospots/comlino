import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { ProjectTaskService } from '../domains/task/index.js'

const RESOURCE = 'example.project.demo.task:manage'
const PATH = '/api/modules/example.project.demo/tasks'

function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

export function registerTaskEndpoints(api: ApiRegistry, service: ProjectTaskService): void {
  api.register({
    id: 'example.project.demo.tasks.list',
    method: 'GET',
    path: PATH,
    access: { type: 'resource', resource: RESOURCE, scope: 'project' },
    handler: async (request) => service.list(authorizationOf(request))
  })

  api.register({
    id: 'example.project.demo.tasks.create',
    method: 'POST',
    path: PATH,
    access: { type: 'resource', resource: RESOURCE, scope: 'project' },
    schema: {
      body: {
        type: 'object',
        required: ['title', 'detail'],
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 128 },
          detail: { type: 'string', minLength: 1, maxLength: 512 },
          status: { type: 'string', enum: ['OPEN', 'DONE'] }
        },
        additionalProperties: false
      }
    },
    audit: { action: 'example.project.demo.task.create', resource: RESOURCE },
    handler: async (request) =>
      service.create(authorizationOf(request), request.body as { title: string; detail: string; status?: 'OPEN' | 'DONE' })
  })
}
