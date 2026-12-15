import type { ApiRegistry } from '@comlino/service'
import { NOTE_MANAGE, WORKSPACE_NOTE_API_PATH } from '../domain/constants/note.constants.js'
import type { CreateNoteRequest } from '../domain/request/create-note.request.js'
import { toWorkspaceNoteVo } from '../mapper/workspace-note.mapper.js'
import type { WorkspaceNoteService } from '../service/workspace-note.service.js'
import { CREATE_NOTE_SCHEMA } from './create-note.schema.js'
import { assertWorkspaceScope, requireNoteAuthorization } from './note-authorization.js'

export function registerCreateWorkspaceNoteEndpoint(
  api: ApiRegistry,
  service: WorkspaceNoteService
): void {
  api.register({
    id: 'example.workspace.demo.workspaces.notes.create',
    method: 'POST',
    summary: 'Create a note in one workspace',
    tags: ['workspace/notes'],
    successStatus: 201,
    path: `${WORKSPACE_NOTE_API_PATH}/:workspaceId/notes`,
    access: { type: 'resource', resource: NOTE_MANAGE, scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    schema: { body: CREATE_NOTE_SCHEMA },
    audit: { action: 'example.workspace.demo.workspace.note.create', resource: NOTE_MANAGE },
    handler: async (request) => {
      const context = requireNoteAuthorization(request)
      assertWorkspaceScope(context, (request.params as { workspaceId: string }).workspaceId)
      return toWorkspaceNoteVo(
        await service.create(context, request.body as CreateNoteRequest)
      )
    }
  })
}
