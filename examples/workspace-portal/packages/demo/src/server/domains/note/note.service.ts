import type { AuthorizationContext } from '@comlino/base'
import type { WorkspaceNoteEntity } from './note.entity.js'
import { WorkspaceNoteRepository, type NoteInput } from './note.repository.js'

export interface NoteView {
  id: string
  title: string
  content: string
  createdAt: string
}

export class WorkspaceNoteService {
  constructor(private readonly repository: WorkspaceNoteRepository) {}

  async list(context: AuthorizationContext): Promise<NoteView[]> {
    const rows = await this.repository.list(context)
    return rows.map((row) => this.toView(row))
  }

  async create(context: AuthorizationContext, input: NoteInput): Promise<NoteView> {
    return this.toView(await this.repository.create(context, input))
  }

  private toView(row: WorkspaceNoteEntity): NoteView {
    return {
      id: row.noteId,
      title: row.title,
      content: row.content,
      createdAt: row.createdAt.toISOString()
    }
  }
}
