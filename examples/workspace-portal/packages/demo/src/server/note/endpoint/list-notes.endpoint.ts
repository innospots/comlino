import type { ApiRegistry } from '@comlino/service'
import { NOTE_API_PATH, NOTE_READ } from '../domain/constants/note.constants.js'
import { toWorkspaceNoteVo } from '../mapper/workspace-note.mapper.js'
import type { WorkspaceNoteService } from '../service/workspace-note.service.js'
import { requireNoteAuthorization } from './note-authorization.js'

export function registerListNotesEndpoint(
  api: ApiRegistry,
  service: WorkspaceNoteService
): void {
  api.register({
    id: 'example.workspace.demo.notes.list',
    method: 'GET',
    summary: 'List workspace notes',
    tags: ['workspace/notes'],
    path: NOTE_API_PATH,
    access: { type: 'resource', resource: NOTE_READ, scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    handler: async (request) => {
      const notes = await service.list(requireNoteAuthorization(request))
      return notes.map(toWorkspaceNoteVo)
    }
  })
}
