import type { ApiRegistry } from '@comlino/service'
import type { FileService } from '../service/file.service.js'
import { authorizationOf, queryOf } from '../../shared/request-context.js'

/** One route: `cm.files.list`. Domain rules live in the service; this only maps transport. */
export function registerListFileEndpoint(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.list',
    method: 'GET',
    path: '/api/files',
    access: { type: 'resource', resource: 'cm.file:list', scope: 'tenant' },
    handler: (request) => {
      const query = queryOf(request)
      return files.list(authorizationOf(request), {
        page: query.page as number,
        pageSize: query.pageSize as number,
        sort: query.sort as never
      })
    }
  })
}
