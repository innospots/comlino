import type { ApiRegistry } from '@comlino/service'
import type { DictionaryService } from '@comlino/console'
import { tenantOf } from '../../request-context.js'

/** One route: `system.dictionaries.list`. Domain rules live in the service; this only maps transport. */
export function registerListDictionaryEndpoint(api: ApiRegistry, dictionaries: DictionaryService): void {
  api.register({
    id: 'system.dictionaries.list',
    method: 'GET',
    path: '/api/system/dictionaries',
    access: { type: 'resource', resource: 'system.dictionary:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => dictionaries.list(tenantOf(request.context))
  })
}
