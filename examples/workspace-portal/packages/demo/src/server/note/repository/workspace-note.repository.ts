import type { AuthorizationContext } from '@comlino/base'
import { WorkspaceRepository, type DatabaseService } from '@comlino/core/database'
import { NOTE_RESOURCE } from '../domain/constants/note.constants.js'
import { WorkspaceNoteEntity } from '../domain/entity/workspace-note.entity.js'
import type { CreateNoteRequest } from '../domain/request/create-note.request.js'

export class WorkspaceNoteRepository {
  private readonly repo: WorkspaceRepository<WorkspaceNoteEntity>

  constructor(db: DatabaseService) {
    this.repo = new WorkspaceRepository(db, {
      entity: WorkspaceNoteEntity,
      resource: NOTE_RESOURCE,
      idField: 'noteId',
      creatableFields: ['title', 'content'],
      updatableFields: ['title', 'content', 'status']
    })
  }

  list(context: AuthorizationContext): Promise<WorkspaceNoteEntity[]> {
    return this.repo.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<WorkspaceNoteEntity[]>
  }

  create(context: AuthorizationContext, input: CreateNoteRequest): Promise<WorkspaceNoteEntity> {
    return this.repo.create(context, { ...input }) as Promise<WorkspaceNoteEntity>
  }
}
