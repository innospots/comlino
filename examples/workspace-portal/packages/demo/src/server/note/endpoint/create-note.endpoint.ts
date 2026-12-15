import type { ApiRegistry } from '@comlino/service'
import { NOTE_API_PATH, NOTE_MANAGE } from '../domain/constants/note.constants.js'
import type { CreateNoteRequest } from '../domain/request/create-note.request.js'
import { toWorkspaceNoteVo } from '../mapper/workspace-note.mapper.js'
import type { WorkspaceNoteService } from '../service/workspace-note.service.js'
import { CREATE_NOTE_SCHEMA } from './create-note.schema.js'
import { requireNoteAuthorization } from './note-authorization.js'

export function registerCreateNoteEndpoint(
  api: ApiRegistry,
  service: WorkspaceNoteService
): void {
  api.register({
    id: 'example.workspace.demo.notes.create',
    method: 'POST',
    summary: 'Create a workspace note',
    tags: ['workspace/notes'],
    successStatus: 201,
    path: NOTE_API_PATH,
    access: { type: 'resource', resource: NOTE_MANAGE, scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    schema: { body: CREATE_NOTE_SCHEMA },
    audit: { action: 'example.workspace.demo.note.create', resource: NOTE_MANAGE },
    handler: async (request) =>
      toWorkspaceNoteVo(
        await service.create(
          requireNoteAuthorization(request),
          request.body as CreateNoteRequest
        )
      )
  })
}
