import type { ApiRegistry } from '@comlino/service'
import { NOTE_READ, WORKSPACE_NOTE_API_PATH } from '../domain/constants/note.constants.js'
import { toWorkspaceNoteVo } from '../mapper/workspace-note.mapper.js'
import type { WorkspaceNoteService } from '../service/workspace-note.service.js'
import { assertWorkspaceScope, requireNoteAuthorization } from './note-authorization.js'

export function registerListWorkspaceNotesEndpoint(
  api: ApiRegistry,
  service: WorkspaceNoteService
): void {
  api.register({
    id: 'example.workspace.demo.workspaces.notes.list',
    method: 'GET',
    summary: 'List notes of one workspace',
    tags: ['workspace/notes'],
    path: `${WORKSPACE_NOTE_API_PATH}/:workspaceId/notes`,
    access: { type: 'resource', resource: NOTE_READ, scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    handler: async (request) => {
      const context = requireNoteAuthorization(request)
      const workspaceId = assertWorkspaceScope(context, (request.params as { workspaceId: string }).workspaceId)
      const notes = await service.list(context)
      void workspaceId
      return notes.map(toWorkspaceNoteVo)
    }
  })
}
