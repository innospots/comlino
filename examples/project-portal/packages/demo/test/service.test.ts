import { describe, expect, it, vi } from 'vitest'
import type { AuthorizationContext } from '@comlino/base'
import type { ProjectTaskEntity } from '../src/server/task/domain/entity/project-task.entity.js'
import { TaskCodes } from '../src/server/task/domain/status/task.status.js'
import type { ProjectTaskRepository } from '../src/server/task/repository/project-task.repository.js'
import { ProjectTaskService } from '../src/server/task/service/project-task.service.js'

const context = { principal: { id: 'usr_test' } } as AuthorizationContext

function entity(overrides: Partial<ProjectTaskEntity> = {}): ProjectTaskEntity {
  return {
    taskId: 'tsk_test',
    title: 'Ship demo',
    detail: 'Task detail',
    status: 'OPEN',
    createdAt: new Date('2026-12-09T00:00:00.000Z'),
    ...overrides
  } as ProjectTaskEntity
}

describe('ProjectTaskService', () => {
  it('maps project-scoped rows to a transport view', async () => {
    const repository = {
      list: vi.fn(async () => [entity()])
    } as unknown as ProjectTaskRepository
    const service = new ProjectTaskService(repository)

    await expect(service.list(context)).resolves.toEqual([
      {
        id: 'tsk_test',
        title: 'Ship demo',
        detail: 'Task detail',
        status: 'OPEN',
        createdAt: '2026-12-09T00:00:00.000Z'
      }
    ])
    expect(repository.list).toHaveBeenCalledWith(context)
  })

  it('rejects blank fields and invalid status with module status codes', async () => {
    const repository = {} as unknown as ProjectTaskRepository
    const service = new ProjectTaskService(repository)
    await expect(service.create(context, { title: ' ', detail: 'x' })).rejects.toMatchObject({
      status: { code: TaskCodes.TITLE_REQUIRED.code }
    })
    await expect(service.create(context, { title: 'x', detail: ' ' })).rejects.toMatchObject({
      status: { code: TaskCodes.DETAIL_REQUIRED.code }
    })
    await expect(
      service.create(context, { title: 'x', detail: 'y', status: 'INVALID' as 'OPEN' })
    ).rejects.toMatchObject({ status: { code: TaskCodes.INVALID_STATUS.code } })
  })

  it('defaults new tasks to OPEN and delegates creation', async () => {
    const repository = {
      create: vi.fn(async () => entity())
    } as unknown as ProjectTaskRepository
    const service = new ProjectTaskService(repository)

    await expect(service.create(context, { title: 'Ship demo', detail: 'Task detail' })).resolves.toMatchObject({
      status: 'OPEN'
    })
    expect(repository.create).toHaveBeenCalledWith(context, {
      title: 'Ship demo',
      detail: 'Task detail',
      status: 'OPEN'
    })
  })
})
