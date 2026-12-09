import type { ApiRegistry } from '@comlino/service'
import type { FileService } from '../service/file.service.js'
import { authorizationOf, queryOf } from '../../shared/request-context.js'
import { toFileVo } from '../mapper/file.mapper.js'

/** One route: `cm.files.list`. */
export function registerListFileEndpoint(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.list',
    method: 'GET',
    path: '/api/files',
    access: { type: 'resource', resource: 'cm.file:list', scope: 'tenant' },
    handler: async (request) => {
      const query = queryOf(request)
      const page = await files.list(authorizationOf(request), {
        page: query.page as number,
        pageSize: query.pageSize as number,
        sort: query.sort as never
      })
      return {
        items: page.items.map(toFileVo),
        total: page.total,
        page: page.page,
        pageSize: page.pageSize
      }
    }
  })
}
