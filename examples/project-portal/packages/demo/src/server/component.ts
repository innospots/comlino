import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import { registerTaskEndpoints } from './task/index.js'
import { ProjectTaskRepository } from './task/repository/project-task.repository.js'
import { ProjectTaskService } from './task/service/project-task.service.js'

export default function component(context: Context): void {
  const db = context.get('database') as DatabaseService
  const service = new ProjectTaskService(new ProjectTaskRepository(db))
  registerTaskEndpoints(context.get('api') as ApiRegistry, service)
}

component.inject = ['api', 'database']
