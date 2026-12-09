import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import { ProjectTaskRepository } from './domains/task/task.repository.js'
import { ProjectTaskService } from './domains/task/task.service.js'
import { registerTaskEndpoints } from './endpoints/task.endpoint.js'

export default function component(context: Context): void {
  const db = context.get('database') as DatabaseService
  const service = new ProjectTaskService(new ProjectTaskRepository(db))
  registerTaskEndpoints(context.get('api') as ApiRegistry, service)
}

component.inject = ['api', 'database']
