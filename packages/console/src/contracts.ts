/**
 * Console-owned contribution contracts.
 *
 * Stable status codes, resources, settings, dictionaries, navigation and messages
 * shared by Admin and Portal. These declarations are frozen before application
 * startup and consumed by the contribution registry.
 */
import { defineCodes, type Realm } from '@comlino/base'
import type { ResourceDefinition, SettingDefinition, DictionaryDefinition, NavigationContribution } from '@comlino/core/runtime'

/** Console-owned status codes; public codes never change after release. */
export const ConsoleCodes = defineCodes('CONSOLE', {
  ROLE_IN_USE: { httpStatus: 409, messageKey: 'console.roleInUse' },
  LAST_OWNER: { httpStatus: 409, messageKey: 'console.lastOwner' },
  INVALID_INVITATION: { httpStatus: 400, messageKey: 'console.invalidInvitation' },
  TENANT_DISABLED: { httpStatus: 403, messageKey: 'console.tenantDisabled' },
  FILE_TOO_LARGE: { httpStatus: 413, messageKey: 'console.fileTooLarge' }
})

/** Stable Console resource catalog, filtered by target at contribution time. */
export const CONSOLE_RESOURCES: ReadonlyArray<Omit<ResourceDefinition, 'targets'> & { targets: Realm[] }> = [
  { code: 'console.home:read', labelKey: 'console.resource.home.read', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.user:list', labelKey: 'console.resource.iam.user.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.user:read', labelKey: 'console.resource.iam.user.read', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.user:disable', labelKey: 'console.resource.iam.user.disable', scope: 'tenant', targets: ['admin'] },
  { code: 'iam.role:list', labelKey: 'console.resource.iam.role.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.role:read', labelKey: 'console.resource.iam.role.read', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.role:create', labelKey: 'console.resource.iam.role.create', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.role:update', labelKey: 'console.resource.iam.role.update', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.role:delete', labelKey: 'console.resource.iam.role.delete', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.role:grant', labelKey: 'console.resource.iam.role.grant', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.binding:list', labelKey: 'console.resource.iam.binding.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.binding:create', labelKey: 'console.resource.iam.binding.create', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.binding:revoke', labelKey: 'console.resource.iam.binding.revoke', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'iam.resource:list', labelKey: 'console.resource.iam.resource.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'system.navigation:list', labelKey: 'console.resource.navigation.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'system.navigation:update', labelKey: 'console.resource.navigation.update', scope: 'tenant', targets: ['admin'] },
  { code: 'system.dictionary:list', labelKey: 'console.resource.dictionary.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'system.dictionary:manage', labelKey: 'console.resource.dictionary.manage', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'system.setting:list', labelKey: 'console.resource.setting.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'system.setting:update', labelKey: 'console.resource.setting.update', scope: 'tenant', targets: ['admin'] },
  { code: 'profile.setting:read', labelKey: 'console.resource.profile.setting.read', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'profile.setting:update', labelKey: 'console.resource.profile.setting.update', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'tenant.tenant:list', labelKey: 'console.resource.tenant.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'tenant.tenant:create', labelKey: 'console.resource.tenant.create', scope: 'platform', targets: ['portal'] },
  { code: 'tenant.tenant:read', labelKey: 'console.resource.tenant.read', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'tenant.tenant:disable', labelKey: 'console.resource.tenant.disable', scope: 'tenant', targets: ['admin'] },
  { code: 'tenant.tenant:transfer', labelKey: 'console.resource.tenant.transfer', scope: 'tenant', targets: ['portal'] },
  { code: 'tenant.profile:read', labelKey: 'console.resource.tenant.profile.read', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'tenant.profile:update', labelKey: 'console.resource.tenant.profile.update', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'tenant.membership:list', labelKey: 'console.resource.membership.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'tenant.membership:invite', labelKey: 'console.resource.membership.invite', scope: 'tenant', targets: ['portal'] },
  { code: 'tenant.membership:remove', labelKey: 'console.resource.membership.remove', scope: 'tenant', targets: ['portal'] },
  // Org-unit tree inside a tenant. Tenant-scoped data like workspace/project —
  // granted at tenant scope, never a separate authorization scope level.
  { code: 'organization.organization:list', labelKey: 'console.resource.organization.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'organization.organization:create', labelKey: 'console.resource.organization.create', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'organization.member:add', labelKey: 'console.resource.organization.member.add', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'workspace.workspace:list', labelKey: 'console.resource.workspace.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'workspace.workspace:create', labelKey: 'console.resource.workspace.create', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'project.project:list', labelKey: 'console.resource.project.list', scope: 'workspace', targets: ['admin', 'portal'] },
  { code: 'project.project:create', labelKey: 'console.resource.project.create', scope: 'workspace', targets: ['admin', 'portal'] },
  { code: 'audit.operation:list', labelKey: 'console.resource.audit.operation.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'audit.operation:export', labelKey: 'console.resource.audit.operation.export', scope: 'tenant', targets: ['admin'] },
  { code: 'audit.login:list', labelKey: 'console.resource.audit.login.list', scope: 'tenant', targets: ['admin'] },
  { code: 'cm.file:list', labelKey: 'console.resource.file.list', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'cm.file:upload', labelKey: 'console.resource.file.upload', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'cm.file:download', labelKey: 'console.resource.file.download', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'cm.file:delete', labelKey: 'console.resource.file.delete', scope: 'tenant', targets: ['admin', 'portal'] },
  { code: 'operations.tenant:list', labelKey: 'console.resource.operations.tenant.list', scope: 'system', targets: ['admin'] },
  { code: 'operations.tenant:read', labelKey: 'console.resource.operations.tenant.read', scope: 'system', targets: ['admin'] },
  { code: 'operations.tenant:disable', labelKey: 'console.resource.operations.tenant.disable', scope: 'system', targets: ['admin'] },
  { code: 'operations.user:list', labelKey: 'console.resource.operations.user.list', scope: 'system', targets: ['admin'] },
  { code: 'operations.audit:list', labelKey: 'console.resource.operations.audit.list', scope: 'system', targets: ['admin'] }
]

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
    key: 'file.maxBytes',
    type: 'number',
    defaultValue: 512 * 1024 * 1024,
    scopes: ['application'],
    labelKey: 'console.setting.file.maxBytes',
    securityFloor: true,
    validator: { type: 'integer', minimum: 1024, maximum: 5 * 1024 * 1024 * 1024 }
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

/** Default Console navigation entries. */
export const CONSOLE_NAVIGATION: ReadonlyArray<NavigationContribution> = [
  { code: 'console.home', labelKey: 'console.nav.home', path: '/', pageId: 'console.home', resource: 'console.home:read', sortOrder: 0 },
  { code: 'console.iam', labelKey: 'console.nav.iam', path: '/iam', pageId: 'comlino.console.iam', resource: 'iam.role:list', sortOrder: 10 },
  { code: 'console.tenants', labelKey: 'console.nav.tenants', path: '/tenants', pageId: 'comlino.console.tenants', resource: 'tenant.tenant:list', sortOrder: 20 },
  { code: 'console.audit', labelKey: 'console.nav.audit', path: '/audit', pageId: 'comlino.console.audit', resource: 'audit.operation:list', sortOrder: 30 },
  { code: 'console.settings', labelKey: 'console.nav.settings', path: '/settings', pageId: 'comlino.console.settings', resource: 'system.setting:list', sortOrder: 50 },
  { code: 'console.dictionaries', labelKey: 'console.nav.dictionaries', path: '/dictionaries', pageId: 'comlino.console.dictionaries', resource: 'system.dictionary:list', sortOrder: 60 }
]

/** Console-owned status/navigation message catalogs. */
export const CONSOLE_MESSAGES: Record<string, Record<string, string>> = {
  'zh-CN': {
    'console.roleInUse': '角色仍被使用，无法删除',
    'console.lastOwner': '不能移除最后一位所有者',
    'console.invalidInvitation': '邀请无效或已过期',
    'console.tenantDisabled': '租户已停用',
    'console.fileTooLarge': '文件超过大小限制',
    'console.nav.home': '首页',
    'console.nav.iam': '角色与权限',
    'console.nav.tenants': '租户',
    'console.nav.audit': '审计',
    'console.nav.settings': '设置',
    'console.nav.dictionaries': '字典'
  },
  'en-US': {
    'console.roleInUse': 'Role is still in use',
    'console.lastOwner': 'Cannot remove the last owner',
    'console.invalidInvitation': 'Invitation is invalid or expired',
    'console.tenantDisabled': 'Tenant is disabled',
    'console.fileTooLarge': 'File exceeds the size limit',
    'console.nav.home': 'Home',
    'console.nav.iam': 'Roles & permissions',
    'console.nav.tenants': 'Tenants',
    'console.nav.audit': 'Audit',
    'console.nav.settings': 'Settings',
    'console.nav.dictionaries': 'Dictionaries'
  }
}
