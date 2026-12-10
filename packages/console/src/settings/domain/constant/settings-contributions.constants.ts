import type { SettingDefinition } from '@comlino/core/runtime'

/** Console setting definitions and defaults. */
export const CONSOLE_SETTINGS: ReadonlyArray<SettingDefinition> = [
  {
    namespace: 'console',
    key: 'pagination.pageSize',
    type: 'number',
    defaultValue: 20,
    scopes: ['application', 'tenant', 'user'],
    labelKey: 'console.setting.pagination.pageSize',
    validator: { type: 'integer', minimum: 1, maximum: 200 }
  },
  {
    namespace: 'console',
    key: 'locale.default',
    type: 'string',
    defaultValue: 'zh-CN',
    scopes: ['application', 'tenant', 'user'],
    labelKey: 'console.setting.locale.default'
  }
]
