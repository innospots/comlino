import type { ApiRegistry } from '@comlino/service'
import { BusinessError, NotFoundError } from '@comlino/base'
import type { FileService } from '../service/file.service.js'
import { authorizationOf } from '../../shared/request-context.js'
import { toFileVo } from '../mapper/file.mapper.js'
import { ConsoleCodes } from '../../contracts.js'

/** The multipart part the adapter hands to this route. */
interface MultipartPart {
  filename: string
  mimetype: string
  /** Present on `@fastify/multipart` streams; flips once the size limit is hit. */
  file: AsyncIterable<Uint8Array> & { truncated?: boolean }
}

/**
 * Reject a stream the parser cut short instead of storing a partial file.
 *
 * `@fastify/multipart` stops reading at its `fileSize` limit and sets
 * `truncated = true`; it does **not** throw, because it cannot know whether the
 * handler would rather keep the prefix. A file store must never do that: the
 * caller would receive a 201 for bytes that are silently different from what it
 * uploaded, and the digest/size recorded would describe the truncated copy.
 *
 * The check runs *after* the stream is drained, because `truncated` is only set
 * once the parser has read past the limit. Throwing inside the source aborts
 * `storage.put`, which discards its temp file, so nothing is left behind.
 */
async function* assertNotTruncated(stream: MultipartPart['file']): AsyncIterable<Uint8Array> {
  for await (const chunk of stream) yield chunk
  if (stream.truncated === true) throw new BusinessError(ConsoleCodes.FILE_TOO_LARGE)
}

/** One route: `cm.files.upload`. */
export function registerUploadFileEndpoint(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.upload',
    method: 'POST',
    path: '/api/files',
    access: { type: 'resource', resource: 'cm.file:upload', scope: 'tenant' },
    successStatus: 201,
    handler: async (request) => {
      const raw = request.raw as { file?: () => Promise<MultipartPart | undefined> }
      const part = await raw.file?.()
      if (!part) throw new NotFoundError(undefined, { reason: 'file part missing' })
      const model = await files.upload(authorizationOf(request), assertNotTruncated(part.file), {
        name: part.filename,
        mime: part.mimetype
      })
      return toFileVo(model)
    }
  })
}
