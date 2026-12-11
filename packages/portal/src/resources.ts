import type { ResourceDefinition } from '@comlino/core/runtime'
import { createResourceCatalogDeclaration } from '@comlino/console'

export const PORTAL_RESOURCES: ReadonlyArray<Omit<ResourceDefinition, 'targets'>> = [
  { code: 'console.home:read', labelKey: 'console.resource.home.read', scope: 'tenant' },
  { code: 'iam.user:list', labelKey: 'console.resource.iam.user.list', scope: 'tenant' },
  { code: 'iam.user:read', labelKey: 'console.resource.iam.user.read', scope: 'tenant' },
  { code: 'iam.role:list', labelKey: 'console.resource.iam.role.list', scope: 'tenant' },
  { code: 'iam.role:read', labelKey: 'console.resource.iam.role.read', scope: 'tenant' },
  { code: 'iam.role:create', labelKey: 'console.resource.iam.role.create', scope: 'tenant' },
  { code: 'iam.role:update', labelKey: 'console.resource.iam.role.update', scope: 'tenant' },
  { code: 'iam.role:delete', labelKey: 'console.resource.iam.role.delete', scope: 'tenant' },
  { code: 'iam.role:grant', labelKey: 'console.resource.iam.role.grant', scope: 'tenant' },
  { code: 'iam.binding:list', labelKey: 'console.resource.iam.binding.list', scope: 'tenant' },
  { code: 'iam.binding:create', labelKey: 'console.resource.iam.binding.create', scope: 'tenant' },
  { code: 'iam.binding:revoke', labelKey: 'console.resource.iam.binding.revoke', scope: 'tenant' },
  { code: 'iam.resource:list', labelKey: 'console.resource.iam.resource.list', scope: 'tenant' },
  { code: 'system.navigation:list', labelKey: 'console.resource.navigation.list', scope: 'tenant' },
  { code: 'system.dictionary:list', labelKey: 'console.resource.dictionary.list', scope: 'tenant' },
  { code: 'system.dictionary:manage', labelKey: 'console.resource.dictionary.manage', scope: 'tenant' },
  { code: 'system.setting:list', labelKey: 'console.resource.setting.list', scope: 'tenant' },
  { code: 'profile.setting:read', labelKey: 'console.resource.profile.setting.read', scope: 'tenant' },
  { code: 'profile.setting:update', labelKey: 'console.resource.profile.setting.update', scope: 'tenant' },
  { code: 'tenant.tenant:list', labelKey: 'console.resource.tenant.list', scope: 'tenant' },
  { code: 'tenant.tenant:create', labelKey: 'console.resource.tenant.create', scope: 'platform' },
  { code: 'tenant.tenant:read', labelKey: 'console.resource.tenant.read', scope: 'tenant' },
  { code: 'tenant.tenant:transfer', labelKey: 'console.resource.tenant.transfer', scope: 'tenant' },
  { code: 'tenant.profile:read', labelKey: 'console.resource.tenant.profile.read', scope: 'tenant' },
  { code: 'tenant.profile:update', labelKey: 'console.resource.tenant.profile.update', scope: 'tenant' },
  { code: 'tenant.membership:list', labelKey: 'console.resource.membership.list', scope: 'tenant' },
  { code: 'tenant.membership:invite', labelKey: 'console.resource.membership.invite', scope: 'tenant' },
  { code: 'tenant.membership:remove', labelKey: 'console.resource.membership.remove', scope: 'tenant' },
  { code: 'workspace.workspace:list', labelKey: 'console.resource.workspace.list', scope: 'tenant' },
  { code: 'workspace.workspace:create', labelKey: 'console.resource.workspace.create', scope: 'tenant' },
  { code: 'workspace.member:list', labelKey: 'console.resource.workspace.member.list', scope: 'workspace' },
  { code: 'workspace.member:manage', labelKey: 'console.resource.workspace.member.manage', scope: 'workspace' },
  { code: 'project.project:list', labelKey: 'console.resource.project.list', scope: 'workspace' },
  { code: 'project.project:create', labelKey: 'console.resource.project.create', scope: 'workspace' },
  { code: 'audit.operation:list', labelKey: 'console.resource.audit.operation.list', scope: 'tenant' },
]

/** Frozen catalog metadata for the built-in Portal resource set. */
export const PORTAL_RESOURCE_CATALOG = createResourceCatalogDeclaration({
  catalogId: 'comlino.portal',
  version: '0.1.0',
  displayName: { 'zh-CN': 'Portal 门户', 'en-US': 'Portal' },
  description: {
    'zh-CN': 'Portal realm 内置门户与租户管理资源',
    'en-US': 'Built-in Portal and tenant management resources'
  },
  resources: PORTAL_RESOURCES
})
