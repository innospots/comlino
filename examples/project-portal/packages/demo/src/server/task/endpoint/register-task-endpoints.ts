import type { ApiRegistry } from '@comlino/service'
import type { ProjectTaskService } from '../service/project-task.service.js'
import { registerCreateTaskEndpoint } from './create-task.endpoint.js'
import { registerListTasksEndpoint } from './list-tasks.endpoint.js'

/** Register every endpoint owned by the project task feature. */
export function registerTaskEndpoints(api: ApiRegistry, service: ProjectTaskService): void {
  registerListTasksEndpoint(api, service)
  registerCreateTaskEndpoint(api, service)
}
