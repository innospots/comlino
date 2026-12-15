import type { ApiRegistry } from '@comlino/service'
import { TASK_API_PATH, TASK_RESOURCE } from '../domain/constants/task.constants.js'
import { toProjectTaskVo } from '../mapper/project-task.mapper.js'
import type { ProjectTaskService } from '../service/project-task.service.js'
import { requireTaskAuthorization } from './task-authorization.js'

export function registerListTasksEndpoint(
  api: ApiRegistry,
  service: ProjectTaskService
): void {
  api.register({
    id: 'example.project.demo.tasks.list',
    method: 'GET',
    summary: 'List project tasks',
    tags: ['project/tasks'],
    path: TASK_API_PATH,
    access: { type: 'resource', resource: TASK_RESOURCE, scope: 'project' },
    dataScope: { require: 'project' },
    handler: async (request) => {
      const tasks = await service.list(requireTaskAuthorization(request))
      return tasks.map(toProjectTaskVo)
    }
  })
}
