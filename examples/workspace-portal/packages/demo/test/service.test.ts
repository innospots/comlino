import { describe, expect, it, vi } from 'vitest'
import type { AuthorizationContext } from '@comlino/base'
import type { WorkspaceNoteEntity } from '../src/server/note/domain/entity/workspace-note.entity.js'
import { NoteCodes } from '../src/server/note/domain/status/note.status.js'
import type { WorkspaceNoteRepository } from '../src/server/note/repository/workspace-note.repository.js'
import { WorkspaceNoteService } from '../src/server/note/service/workspace-note.service.js'

const context = { principal: { id: 'usr_test' } } as AuthorizationContext

function entity(overrides: Partial<WorkspaceNoteEntity> = {}): WorkspaceNoteEntity {
  return {
    noteId: 'wno_test',
    title: 'First note',
    content: 'Hello',
    createdAt: new Date('2026-12-09T00:00:00.000Z'),
    ...overrides
  } as WorkspaceNoteEntity
}

describe('WorkspaceNoteService', () => {
  it('maps workspace-scoped rows to a transport view', async () => {
    const repository = {
      list: vi.fn(async () => [entity()])
    } as unknown as WorkspaceNoteRepository
    const service = new WorkspaceNoteService(repository)

    await expect(service.list(context)).resolves.toEqual([
      {
        id: 'wno_test',
        title: 'First note',
        content: 'Hello',
        createdAt: '2026-12-09T00:00:00.000Z'
      }
    ])
    expect(repository.list).toHaveBeenCalledWith(context)
  })

  it('rejects blank title/content with module status codes', async () => {
    const repository = {} as unknown as WorkspaceNoteRepository
    const service = new WorkspaceNoteService(repository)
    await expect(service.create(context, { title: '   ', content: 'x' })).rejects.toMatchObject({
      status: { code: NoteCodes.TITLE_REQUIRED.code }
    })
    await expect(service.create(context, { title: 'x', content: ' ' })).rejects.toMatchObject({
      status: { code: NoteCodes.CONTENT_REQUIRED.code }
    })
  })

  it('passes the creation input through the repository', async () => {
    const repository = {
      create: vi.fn(async () => entity({ title: 'Created', content: 'Body' }))
    } as unknown as WorkspaceNoteRepository
    const service = new WorkspaceNoteService(repository)

    await expect(service.create(context, { title: 'Created', content: 'Body' })).resolves.toMatchObject({
      title: 'Created',
      content: 'Body'
    })
    expect(repository.create).toHaveBeenCalledWith(context, { title: 'Created', content: 'Body' })
  })
})
