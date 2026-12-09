import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import { WorkspaceNoteRepository } from './domains/note/note.repository.js'
import { WorkspaceNoteService } from './domains/note/note.service.js'
import { registerNoteEndpoints } from './endpoints/note.endpoint.js'

export default function component(context: Context): void {
  const db = context.get('database') as DatabaseService
  const service = new WorkspaceNoteService(new WorkspaceNoteRepository(db))
  registerNoteEndpoints(context.get('api') as ApiRegistry, service)
}

component.inject = ['api', 'database']
