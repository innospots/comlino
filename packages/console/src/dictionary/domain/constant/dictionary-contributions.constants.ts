import type { DictionaryDefinition } from '@comlino/core/runtime'

/** Console dictionary definitions. */
export const CONSOLE_DICTIONARIES: ReadonlyArray<DictionaryDefinition> = [
  {
    namespace: 'console',
    code: 'record-status',
    labelKey: 'console.dictionary.recordStatus',
    items: [
      { value: 'ACTIVE', labelKey: 'console.dictionary.recordStatus.active', sortOrder: 1 },
      { value: 'DISABLED', labelKey: 'console.dictionary.recordStatus.disabled', sortOrder: 2 },
      { value: 'ARCHIVED', labelKey: 'console.dictionary.recordStatus.archived', sortOrder: 3 }
    ]
  },
  {
    namespace: 'console',
    code: 'member-status',
    labelKey: 'console.dictionary.memberStatus',
    items: [
      { value: 'ACTIVE', labelKey: 'console.dictionary.memberStatus.active', sortOrder: 1 },
      { value: 'INVITED', labelKey: 'console.dictionary.memberStatus.invited', sortOrder: 2 },
      { value: 'REMOVED', labelKey: 'console.dictionary.memberStatus.removed', sortOrder: 3 }
    ]
  }
]
