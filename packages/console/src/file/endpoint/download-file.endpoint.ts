import type { ApiRegistry } from '@comlino/service'
import type { FileService } from '../service/file.service.js'
import { authorizationOf } from '../../shared/request-context.js'

/** One route: `cm.files.download`. Domain rules live in the service; this only maps transport. */
export function registerDownloadFileEndpoint(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.download',
    method: 'GET',
    path: '/api/files/:id/download',
    access: { type: 'resource', resource: 'cm.file:download', scope: 'tenant' },
    responseMode: 'stream',
    handler: async (request) => {
      const result = await files.download(authorizationOf(request), (request.params as { id: string }).id)
      return { body: result.stream, contentType: result.file.mime, fileName: result.file.name }
    }
  })
}
