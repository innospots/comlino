import type { AuthorizationContext } from '@comlino/base'
import { WorkspaceRepository, type DatabaseService } from '@comlino/core/database'
import { REPORT_RESOURCE } from '../../note/domain/constants/note.constants.js'
import { WorkspaceNoteEntity } from '../../note/domain/entity/workspace-note.entity.js'

/** Workspace-scoped read access for the report resource. */
export class WorkspaceReportRepository {
  private readonly notes: WorkspaceRepository<WorkspaceNoteEntity>

  constructor(db: DatabaseService) {
    this.notes = new WorkspaceRepository(db, {
      entity: WorkspaceNoteEntity,
      resource: REPORT_RESOURCE,
      idField: 'noteId'
    })
  }

  listNotes(context: AuthorizationContext): Promise<WorkspaceNoteEntity[]> {
    return this.notes.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<WorkspaceNoteEntity[]>
  }
}
