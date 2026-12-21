import type { ResourceDefinition } from '@comlino/core/runtime'
import { createResourceCatalogDeclaration } from '@comlino/console'

export const ADMIN_RESOURCES: ReadonlyArray<Omit<ResourceDefinition, 'targets'>> = [
  { code: 'admin.console.home:read', labelKey: 'console.resource.home.read', scope: 'system' },
  { code: 'admin.iam.user:create', labelKey: 'console.resource.iam.user.create', scope: 'system' },
  { code: 'admin.iam.user:list', labelKey: 'console.resource.iam.user.list', scope: 'system' },
  { code: 'admin.iam.user:read', labelKey: 'console.resource.iam.user.read', scope: 'system' },
  { code: 'admin.iam.user:disable', labelKey: 'console.resource.iam.user.disable', scope: 'system' },
  { code: 'admin.iam.user:reset-password', labelKey: 'console.resource.iam.user.resetPassword', scope: 'system' },
  { code: 'admin.iam.role:list', labelKey: 'console.resource.iam.role.list', scope: 'system' },
  { code: 'admin.iam.role:read', labelKey: 'console.resource.iam.role.read', scope: 'system' },
  { code: 'admin.iam.role:create', labelKey: 'console.resource.iam.role.create', scope: 'system' },
  { code: 'admin.iam.role:update', labelKey: 'console.resource.iam.role.update', scope: 'system' },
  { code: 'admin.iam.role:delete', labelKey: 'console.resource.iam.role.delete', scope: 'system' },
  { code: 'admin.iam.role:grant', labelKey: 'console.resource.iam.role.grant', scope: 'system' },
  { code: 'admin.iam.binding:list', labelKey: 'console.resource.iam.binding.list', scope: 'system' },
  { code: 'admin.iam.binding:create', labelKey: 'console.resource.iam.binding.create', scope: 'system' },
  { code: 'admin.iam.binding:revoke', labelKey: 'console.resource.iam.binding.revoke', scope: 'system' },
  { code: 'admin.iam.resource:list', labelKey: 'console.resource.iam.resource.list', scope: 'system' },
  { code: 'admin.system.navigation:list', labelKey: 'console.resource.navigation.list', scope: 'system' },
  { code: 'admin.system.navigation:update', labelKey: 'console.resource.navigation.update', scope: 'system' },
  { code: 'admin.system.dictionary:list', labelKey: 'console.resource.dictionary.list', scope: 'system' },
  { code: 'admin.system.dictionary:manage', labelKey: 'console.resource.dictionary.manage', scope: 'system' },
  { code: 'admin.system.setting:list', labelKey: 'console.resource.setting.list', scope: 'system' },
  { code: 'admin.system.setting:update', labelKey: 'console.resource.setting.update', scope: 'system' },
  { code: 'admin.profile.setting:read', labelKey: 'console.resource.profile.setting.read', scope: 'system' },
  { code: 'admin.profile.setting:update', labelKey: 'console.resource.profile.setting.update', scope: 'system' },
  { code: 'admin.tenant.tenant:list', labelKey: 'console.resource.tenant.list', scope: 'system' },
  { code: 'admin.tenant.tenant:read', labelKey: 'console.resource.tenant.read', scope: 'system' },
  { code: 'admin.tenant.tenant:disable', labelKey: 'console.resource.tenant.disable', scope: 'system' },
  { code: 'admin.tenant.profile:read', labelKey: 'console.resource.tenant.profile.read', scope: 'system' },
  { code: 'admin.tenant.profile:update', labelKey: 'console.resource.tenant.profile.update', scope: 'system' },
  { code: 'admin.tenant.membership:list', labelKey: 'console.resource.membership.list', scope: 'system' },
  { code: 'admin.audit.operation:list', labelKey: 'console.resource.audit.operation.list', scope: 'system' },
  { code: 'admin.audit.operation:export', labelKey: 'console.resource.audit.operation.export', scope: 'system' },
  { code: 'admin.audit.login:list', labelKey: 'console.resource.audit.login.list', scope: 'system' },
  { code: 'operations.tenant:list', labelKey: 'console.resource.operations.tenant.list', scope: 'system' },
  { code: 'operations.tenant:read', labelKey: 'console.resource.operations.tenant.read', scope: 'system' },
  { code: 'operations.tenant:disable', labelKey: 'console.resource.operations.tenant.disable', scope: 'system' },
  { code: 'operations.user:list', labelKey: 'console.resource.operations.user.list', scope: 'system' },
  { code: 'operations.audit:list', labelKey: 'console.resource.operations.audit.list', scope: 'system' }
]

/** Former built-in codes accepted when loading existing Admin grants or configuration. */
export const ADMIN_RESOURCE_ALIASES = new Map(
  ADMIN_RESOURCES.filter(({ code }) => code.startsWith('admin.')).map(({ code }) => [code.slice('admin.'.length), code])
)

/** Frozen catalog metadata for the built-in Admin resource set. */
export const ADMIN_RESOURCE_CATALOG = createResourceCatalogDeclaration({
  catalogId: 'comlino.admin',
  version: '0.1.0',
  displayName: { 'zh-CN': 'Admin 平台', 'en-US': 'Admin Platform' },
  description: {
    'zh-CN': 'Admin realm 内置平台管理资源',
    'en-US': 'Built-in Admin realm management resources'
  },
  resources: ADMIN_RESOURCES
})
