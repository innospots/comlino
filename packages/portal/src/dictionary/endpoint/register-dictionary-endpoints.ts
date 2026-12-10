import type { ApiRegistry } from '@comlino/service'
import type { DictionaryService } from '@comlino/console'
import { registerListDictionaryEndpoint } from './list-dictionary.endpoint.js'
import { registerManageDictionaryEndpoint } from './manage-dictionary.endpoint.js'

/** Registers every `dictionary` route. Components call only this aggregator. */
export function registerDictionaryEndpoints(api: ApiRegistry, dictionaries: DictionaryService): void {
  registerListDictionaryEndpoint(api, dictionaries)
  registerManageDictionaryEndpoint(api, dictionaries)
}
