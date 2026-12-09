import type { AuthorizationContext } from '@comlino/base'
import { ProjectRepository, type DatabaseService } from '@comlino/core/database'
import { ProjectTaskEntity } from './task.entity.js'

export interface TaskInput {
  title: string
  detail: string
  status?: 'OPEN' | 'DONE'
}

export class ProjectTaskRepository {
  private readonly repo: ProjectRepository<ProjectTaskEntity>

  constructor(db: DatabaseService) {
    this.repo = new ProjectRepository(db, {
      entity: ProjectTaskEntity,
      resource: 'example.project.demo.task:manage',
      idField: 'taskId',
      creatableFields: ['title', 'detail', 'status'],
      updatableFields: ['title', 'detail', 'status']
    })
  }

  list(context: AuthorizationContext): Promise<ProjectTaskEntity[]> {
    return this.repo.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<ProjectTaskEntity[]>
  }

  create(context: AuthorizationContext, input: TaskInput): Promise<ProjectTaskEntity> {
    return this.repo.create(context, {
      title: input.title,
      detail: input.detail,
      status: input.status ?? 'OPEN'
    }) as Promise<ProjectTaskEntity>
  }
}
