import type { NavigationContribution } from '@comlino/core/runtime'

/** Default Console navigation entries. */
export const CONSOLE_NAVIGATION: ReadonlyArray<NavigationContribution> = [
  { code: 'console.home', labelKey: 'console.nav.home', path: '/', pageId: 'console.home', resource: 'console.home:read', sortOrder: 0 },
  { code: 'console.iam', labelKey: 'console.nav.iam', path: '/iam', pageId: 'comlino.console.iam', resource: 'iam.role:list', sortOrder: 10 },
  { code: 'console.tenants', labelKey: 'console.nav.tenants', path: '/tenants', pageId: 'comlino.console.tenants', resource: 'tenant.tenant:list', sortOrder: 20 },
  { code: 'console.audit', labelKey: 'console.nav.audit', path: '/audit', pageId: 'comlino.console.audit', resource: 'audit.operation:list', sortOrder: 30 },
  { code: 'console.settings', labelKey: 'console.nav.settings', path: '/settings', pageId: 'comlino.console.settings', resource: 'system.setting:list', sortOrder: 50 },
  { code: 'console.dictionaries', labelKey: 'console.nav.dictionaries', path: '/dictionaries', pageId: 'comlino.console.dictionaries', resource: 'system.dictionary:list', sortOrder: 60 }
]
