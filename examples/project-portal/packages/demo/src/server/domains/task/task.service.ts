import type { AuthorizationContext } from '@comlino/base'
import type { TaskInput } from './task.repository.js'
import type { ProjectTaskEntity } from './task.entity.js'
import { ProjectTaskRepository } from './task.repository.js'

export interface TaskView {
  id: string
  title: string
  detail: string
  status: 'OPEN' | 'DONE'
  createdAt: string
}

export class ProjectTaskService {
  constructor(private readonly repository: ProjectTaskRepository) {}

  async list(context: AuthorizationContext): Promise<TaskView[]> {
    const rows = await this.repository.list(context)
    return rows.map((row) => this.toView(row))
  }

  async create(context: AuthorizationContext, input: TaskInput): Promise<TaskView> {
    return this.toView(await this.repository.create(context, input))
  }

  private toView(row: ProjectTaskEntity): TaskView {
    return {
      id: row.taskId,
      title: row.title,
      detail: row.detail,
      status: row.status,
      createdAt: row.createdAt.toISOString()
    }
  }
}
