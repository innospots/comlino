import { BusinessError, type AuthorizationContext } from '@comlino/base'
import type { WorkspaceNoteEntity } from '../domain/entity/workspace-note.entity.js'
import type { WorkspaceNoteModel } from '../domain/model/workspace-note.model.js'
import type { CreateNoteRequest } from '../domain/request/create-note.request.js'
import { NoteCodes } from '../domain/status/note.status.js'
import { WorkspaceNoteRepository } from '../repository/workspace-note.repository.js'

export class WorkspaceNoteService {
  constructor(private readonly repository: WorkspaceNoteRepository) {}

  async list(context: AuthorizationContext): Promise<WorkspaceNoteModel[]> {
    const rows = await this.repository.list(context)
    return rows.map((row) => this.toModel(row))
  }

  async create(
    context: AuthorizationContext,
    input: CreateNoteRequest
  ): Promise<WorkspaceNoteModel> {
    const title = input.title.trim()
    const content = input.content.trim()
    if (title === '') throw new BusinessError(NoteCodes.TITLE_REQUIRED, { field: 'title' })
    if (content === '') throw new BusinessError(NoteCodes.CONTENT_REQUIRED, { field: 'content' })
    return this.toModel(await this.repository.create(context, { title, content }))
  }

  private toModel(row: WorkspaceNoteEntity): WorkspaceNoteModel {
    return {
      id: row.noteId,
      title: row.title,
      content: row.content,
      createdAt: row.createdAt.toISOString()
    }
  }
}
