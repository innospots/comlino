import type { ApiRegistry } from '@comlino/service'
import { NotFoundError } from '@comlino/base'
import type { FileService } from '../service/file.service.js'
import { authorizationOf } from '../../shared/request-context.js'

/** One route: `cm.files.upload`. Domain rules live in the service; this only maps transport. */
export function registerUploadFileEndpoint(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.upload',
    method: 'POST',
    path: '/api/files',
    access: { type: 'resource', resource: 'cm.file:upload', scope: 'tenant' },
    successStatus: 201,
    handler: async (request) => {
      const raw = request.raw as {
        file?: () => Promise<{ filename: string; mimetype: string; file: AsyncIterable<Uint8Array> } | undefined>
      }
      const part = await raw.file?.()
      if (!part) throw new NotFoundError(undefined, { reason: 'file part missing' })
      return files.upload(authorizationOf(request), part.file, { name: part.filename, mime: part.mimetype })
    }
  })
}
