import type { ApiRegistry } from '@comlino/service'
import type { DictionaryService } from '@comlino/console'
import { authorizationOf, tenantOf } from '../../request-context.js'
import { DICTIONARY_SCHEMA } from '../domain/request/dictionary.schema.js'

/** One route: `system.dictionaries.manage`. Domain rules live in the service; this only maps transport. */
export function registerManageDictionaryEndpoint(api: ApiRegistry, dictionaries: DictionaryService): void {
  api.register({
    id: 'system.dictionaries.manage',
    method: 'PUT',
    path: '/api/system/dictionaries/:namespace/:code',
    access: { type: 'resource', resource: 'system.dictionary:manage', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    schema: { body: DICTIONARY_SCHEMA },
    handler: async (request) => {
      const params = request.params as { namespace: string; code: string }
      const body = request.body as { items: Array<{ value: string; labelI18n: Record<string, string>; sortOrder?: number }> }
      await dictionaries.setItems({
        tenantId: tenantOf(request.context),
        namespace: params.namespace,
        code: params.code,
        items: body.items,
        actor: authorizationOf(request)
      })
      return { updated: true }
    }
  })
}
