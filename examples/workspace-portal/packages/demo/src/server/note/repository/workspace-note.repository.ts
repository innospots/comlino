import type { AuthorizationContext } from '@comlino/base'
import { WorkspaceRepository, type DatabaseService } from '@comlino/core/database'
import { NOTE_MANAGE, NOTE_READ } from '../domain/constants/note.constants.js'
import { WorkspaceNoteEntity } from '../domain/entity/workspace-note.entity.js'
import type { CreateNoteRequest } from '../domain/request/create-note.request.js'

export class WorkspaceNoteRepository {
  private readonly read: WorkspaceRepository<WorkspaceNoteEntity>
  private readonly write: WorkspaceRepository<WorkspaceNoteEntity>

  constructor(db: DatabaseService) {
    const options = {
      entity: WorkspaceNoteEntity,
      idField: 'noteId',
      creatableFields: ['title', 'content'],
      updatableFields: ['title', 'content', 'status']
    }
    this.read = new WorkspaceRepository(db, { ...options, resource: NOTE_READ })
    this.write = new WorkspaceRepository(db, { ...options, resource: NOTE_MANAGE })
  }

  list(context: AuthorizationContext): Promise<WorkspaceNoteEntity[]> {
    return this.read.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<WorkspaceNoteEntity[]>
  }

  create(context: AuthorizationContext, input: CreateNoteRequest): Promise<WorkspaceNoteEntity> {
    return this.write.create(context, { ...input }) as Promise<WorkspaceNoteEntity>
  }
}
