import { BusinessError, type AuthorizationContext } from '@comlino/base'
import type { ProjectTaskEntity } from '../domain/entity/project-task.entity.js'
import type { ProjectTaskModel } from '../domain/model/project-task.model.js'
import type { CreateTaskRequest } from '../domain/request/create-task.request.js'
import { TaskCodes } from '../domain/status/task.status.js'
import { ProjectTaskRepository } from '../repository/project-task.repository.js'

export class ProjectTaskService {
  constructor(private readonly repository: ProjectTaskRepository) {}

  async list(context: AuthorizationContext): Promise<ProjectTaskModel[]> {
    const rows = await this.repository.list(context)
    return rows.map((row) => this.toModel(row))
  }

  async create(
    context: AuthorizationContext,
    input: CreateTaskRequest
  ): Promise<ProjectTaskModel> {
    const title = input.title.trim()
    const detail = input.detail.trim()
    if (title === '') throw new BusinessError(TaskCodes.TITLE_REQUIRED, { field: 'title' })
    if (detail === '') throw new BusinessError(TaskCodes.DETAIL_REQUIRED, { field: 'detail' })
    const status = input.status ?? 'OPEN'
    if (status !== 'OPEN' && status !== 'DONE') {
      throw new BusinessError(TaskCodes.INVALID_STATUS, { field: 'status' })
    }
    return this.toModel(await this.repository.create(context, { title, detail, status }))
  }

  private toModel(row: ProjectTaskEntity): ProjectTaskModel {
    return {
      id: row.taskId,
      title: row.title,
      detail: row.detail,
      status: row.status,
      createdAt: row.createdAt.toISOString()
    }
  }
}
