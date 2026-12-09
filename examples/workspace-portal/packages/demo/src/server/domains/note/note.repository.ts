import type { AuthorizationContext } from '@comlino/base'
import { WorkspaceRepository, type DatabaseService } from '@comlino/core/database'
import { WorkspaceNoteEntity } from './note.entity.js'

export interface NoteInput {
  title: string
  content: string
}

export class WorkspaceNoteRepository {
  private readonly repo: WorkspaceRepository<WorkspaceNoteEntity>

  constructor(db: DatabaseService) {
    this.repo = new WorkspaceRepository(db, {
      entity: WorkspaceNoteEntity,
      resource: 'example.workspace.demo.note:manage',
      idField: 'noteId',
      creatableFields: ['title', 'content'],
      updatableFields: ['title', 'content', 'status']
    })
  }

  list(context: AuthorizationContext): Promise<WorkspaceNoteEntity[]> {
    return this.repo.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<WorkspaceNoteEntity[]>
  }

  create(context: AuthorizationContext, input: NoteInput): Promise<WorkspaceNoteEntity> {
    return this.repo.create(context, { ...input }) as Promise<WorkspaceNoteEntity>
  }
}
