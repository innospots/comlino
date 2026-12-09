import type { WorkspaceNoteModel } from '../domain/model/workspace-note.model.js'
import type { WorkspaceNoteVo } from '../domain/vo/workspace-note.vo.js'

/** Domain model -> module transport view. */
export function toWorkspaceNoteVo(model: WorkspaceNoteModel): WorkspaceNoteVo {
  return {
    id: model.id,
    title: model.title,
    content: model.content,
    createdAt: model.createdAt
  }
}
