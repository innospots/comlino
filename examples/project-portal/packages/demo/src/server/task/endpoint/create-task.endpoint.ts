import type { ApiRegistry } from '@comlino/service'
import { TASK_API_PATH, TASK_RESOURCE } from '../domain/constants/task.constants.js'
import type { CreateTaskRequest } from '../domain/request/create-task.request.js'
import { toProjectTaskVo } from '../mapper/project-task.mapper.js'
import type { ProjectTaskService } from '../service/project-task.service.js'
import { CREATE_TASK_SCHEMA } from './create-task.schema.js'
import { requireTaskAuthorization } from './task-authorization.js'

export function registerCreateTaskEndpoint(
  api: ApiRegistry,
  service: ProjectTaskService
): void {
  api.register({
    id: 'example.project.demo.tasks.create',
    method: 'POST',
    summary: 'Create a project task',
    tags: ['project/tasks'],
    successStatus: 201,
    path: TASK_API_PATH,
    access: { type: 'resource', resource: TASK_RESOURCE, scope: 'project' },
    dataScope: { require: 'project' },
    schema: { body: CREATE_TASK_SCHEMA },
    audit: { action: 'example.project.demo.task.create', resource: TASK_RESOURCE },
    handler: async (request) =>
      toProjectTaskVo(
        await service.create(
          requireTaskAuthorization(request),
          request.body as CreateTaskRequest
        )
      )
  })
}
