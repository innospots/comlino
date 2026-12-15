import type { AuthorizationContext } from '@comlino/base'
import type { WorkspaceReportRepository } from '../repository/workspace-report.repository.js'

/** Workspace-scoped report derived from the workspace's own notes. */
export class WorkspaceReportService {
  constructor(private readonly repository: WorkspaceReportRepository) {}

  async get(context: AuthorizationContext, workspaceId: string): Promise<{
    workspaceId: string
    totalNotes: number
    activeNotes: number
    latestNotes: Array<{ id: string; title: string; createdAt: string }>
    generatedAt: string
  }> {
    const notes = await this.repository.listNotes(context)
    return {
      workspaceId,
      totalNotes: notes.length,
      activeNotes: notes.length,
      latestNotes: notes.slice(0, 5).map((note) => ({
        id: note.noteId,
        title: note.title,
        createdAt: note.createdAt.toISOString()
      })),
      generatedAt: new Date().toISOString()
    }
  }
}
