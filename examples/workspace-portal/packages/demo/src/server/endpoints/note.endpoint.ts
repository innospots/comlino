import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import type { WorkspaceNoteService } from '../domains/note/index.js'

const RESOURCE = 'example.workspace.demo.note:manage'
const PATH = '/api/modules/example.workspace.demo/notes'

function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

export function registerNoteEndpoints(api: ApiRegistry, service: WorkspaceNoteService): void {
  api.register({
    id: 'example.workspace.demo.notes.list',
    method: 'GET',
    path: PATH,
    access: { type: 'resource', resource: RESOURCE, scope: 'workspace' },
    handler: async (request) => service.list(authorizationOf(request))
  })

  api.register({
    id: 'example.workspace.demo.notes.create',
    method: 'POST',
    path: PATH,
    access: { type: 'resource', resource: RESOURCE, scope: 'workspace' },
    schema: {
      body: {
        type: 'object',
        required: ['title', 'content'],
        properties: {
          title: { type: 'string', minLength: 1, maxLength: 128 },
          content: { type: 'string', minLength: 1, maxLength: 512 }
        },
        additionalProperties: false
      }
    },
    audit: { action: 'example.workspace.demo.note.create', resource: RESOURCE },
    handler: async (request) =>
      service.create(authorizationOf(request), request.body as { title: string; content: string })
  })
}
