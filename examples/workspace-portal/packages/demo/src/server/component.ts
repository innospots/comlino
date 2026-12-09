import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import { registerNoteEndpoints } from './note/index.js'
import { WorkspaceNoteRepository } from './note/repository/workspace-note.repository.js'
import { WorkspaceNoteService } from './note/service/workspace-note.service.js'

export default function component(context: Context): void {
  const db = context.get('database') as DatabaseService
  const service = new WorkspaceNoteService(new WorkspaceNoteRepository(db))
  registerNoteEndpoints(context.get('api') as ApiRegistry, service)
}

component.inject = ['api', 'database']
