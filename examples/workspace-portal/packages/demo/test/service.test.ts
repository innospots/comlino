import { describe, expect, it, vi } from 'vitest'
import type { AuthorizationContext } from '@comlino/base'
import type { WorkspaceNoteEntity } from '../src/server/domains/note/note.entity.js'
import type { WorkspaceNoteRepository } from '../src/server/domains/note/note.repository.js'
import { WorkspaceNoteService } from '../src/server/domains/note/note.service.js'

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
