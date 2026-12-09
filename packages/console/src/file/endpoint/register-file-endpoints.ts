import type { ApiRegistry } from '@comlino/service'
import type { FileService } from '../service/file.service.js'
import { registerListFileEndpoint } from './list-file.endpoint.js'
import { registerUploadFileEndpoint } from './upload-file.endpoint.js'
import { registerDownloadFileEndpoint } from './download-file.endpoint.js'
import { registerDeleteFileEndpoint } from './delete-file.endpoint.js'

/** Registers every `file` route. Components call only this aggregator. */
export function registerFileEndpoints(api: ApiRegistry, files: FileService): void {
  registerListFileEndpoint(api, files)
  registerUploadFileEndpoint(api, files)
  registerDownloadFileEndpoint(api, files)
  registerDeleteFileEndpoint(api, files)
}
