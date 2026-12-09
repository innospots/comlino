import type { ApiRegistry } from '@comlino/service'
import type { FileService } from '../service/file.service.js'
import { authorizationOf } from '../../shared/request-context.js'

/** One route: `cm.files.delete`. Domain rules live in the service; this only maps transport. */
export function registerDeleteFileEndpoint(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.delete',
    method: 'DELETE',
    path: '/api/files/:id',
    access: { type: 'resource', resource: 'cm.file:delete', scope: 'tenant' },
    handler: async (request) => {
      await files.delete(authorizationOf(request), (request.params as { id: string }).id)
      return { deleted: true }
    }
  })
}
