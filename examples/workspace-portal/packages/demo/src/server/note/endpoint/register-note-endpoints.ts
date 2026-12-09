import type { ApiRegistry } from '@comlino/service'
import type { WorkspaceNoteService } from '../service/workspace-note.service.js'
import { registerCreateNoteEndpoint } from './create-note.endpoint.js'
import { registerListNotesEndpoint } from './list-notes.endpoint.js'

/** Register every endpoint owned by the workspace note feature. */
export function registerNoteEndpoints(api: ApiRegistry, service: WorkspaceNoteService): void {
  registerListNotesEndpoint(api, service)
  registerCreateNoteEndpoint(api, service)
}
