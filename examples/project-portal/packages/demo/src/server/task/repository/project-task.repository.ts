import type { AuthorizationContext } from '@comlino/base'
import { ProjectRepository, type DatabaseService } from '@comlino/core/database'
import { TASK_RESOURCE } from '../domain/constants/task.constants.js'
import { ProjectTaskEntity } from '../domain/entity/project-task.entity.js'
import type { CreateTaskRequest } from '../domain/request/create-task.request.js'

export class ProjectTaskRepository {
  private readonly repo: ProjectRepository<ProjectTaskEntity>

  constructor(db: DatabaseService) {
    this.repo = new ProjectRepository(db, {
      entity: ProjectTaskEntity,
      resource: TASK_RESOURCE,
      idField: 'taskId',
      creatableFields: ['title', 'detail', 'status'],
      updatableFields: ['title', 'detail', 'status']
    })
  }

  list(context: AuthorizationContext): Promise<ProjectTaskEntity[]> {
    return this.repo.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<ProjectTaskEntity[]>
  }

  create(context: AuthorizationContext, input: CreateTaskRequest): Promise<ProjectTaskEntity> {
    return this.repo.create(context, {
      title: input.title,
      detail: input.detail,
      status: input.status ?? 'OPEN'
    }) as Promise<ProjectTaskEntity>
  }
}
