import type {
  ResourceCatalogDeclaration,
  ResourceCatalogEntry,
  ResourceDefinition,
  ResourceText
} from '@comlino/core/runtime'

/** One node accepted by the Pactor CatalogTree/PermissionGrantPanel contract. */
export interface ResourceCatalogNode {
  resourceKey: string
  resourceType: 'MODULE'
  displayName: string
  children?: ResourceCatalogNode[]
  grants: {
    viewGroups: ResourceCatalogGrantGroup[]
    operationGroups: ResourceCatalogGrantGroup[]
  }
}

export interface ResourceCatalogGrantGroup {
  group: string
  displayName: string
  items: Array<{ resourceKey: string; grantName: string; displayName: string }>
}

const DOMAIN_NAMES: Record<string, ResourceText> = {
  'admin.iam': { 'zh-CN': '身份与权限', 'en-US': 'Identity & Access' },
  'admin.system': { 'zh-CN': '系统管理', 'en-US': 'System Management' },
  'admin.tenant': { 'zh-CN': '租户管理', 'en-US': 'Tenant Management' },
  'admin.audit': { 'zh-CN': '审计日志', 'en-US': 'Audit Logs' },
  'admin.profile': { 'zh-CN': '个人资料', 'en-US': 'Profile' },
  'admin.console': { 'zh-CN': '控制台', 'en-US': 'Console' },
  operations: { 'zh-CN': '运营管理', 'en-US': 'Operations Management' }
}

const OBJECT_NAMES: Record<string, ResourceText> = {
  role: { 'zh-CN': '角色', 'en-US': 'Role' },
  user: { 'zh-CN': '用户', 'en-US': 'User' },
  tenant: { 'zh-CN': '租户', 'en-US': 'Tenant' },
  membership: { 'zh-CN': '成员', 'en-US': 'Membership' },
  binding: { 'zh-CN': '角色绑定', 'en-US': 'Role binding' },
  resource: { 'zh-CN': '资源', 'en-US': 'Resource' },
  setting: { 'zh-CN': '设置', 'en-US': 'Setting' },
  dictionary: { 'zh-CN': '字典', 'en-US': 'Dictionary' },
  navigation: { 'zh-CN': '导航', 'en-US': 'Navigation' },
  audit: { 'zh-CN': '审计', 'en-US': 'Audit' },
  login: { 'zh-CN': '登录', 'en-US': 'Login' },
  operation: { 'zh-CN': '操作', 'en-US': 'Operation' },
  home: { 'zh-CN': '首页', 'en-US': 'Home' },
  profile: { 'zh-CN': '资料', 'en-US': 'Profile' },
  preference: { 'zh-CN': '偏好', 'en-US': 'Preference' },
  contact: { 'zh-CN': '联系方式', 'en-US': 'Contact' }
}

const ACTION_NAMES: Record<string, ResourceText> = {
  list: { 'zh-CN': '列表', 'en-US': 'List' },
  read: { 'zh-CN': '查看', 'en-US': 'View' },
  view: { 'zh-CN': '查看', 'en-US': 'View' },
  create: { 'zh-CN': '新建', 'en-US': 'Create' },
  update: { 'zh-CN': '修改', 'en-US': 'Update' },
  delete: { 'zh-CN': '删除', 'en-US': 'Delete' },
  grant: { 'zh-CN': '授权', 'en-US': 'Grant' },
  disable: { 'zh-CN': '停用', 'en-US': 'Disable' },
  manage: { 'zh-CN': '管理', 'en-US': 'Manage' },
  export: { 'zh-CN': '导出', 'en-US': 'Export' },
  operate: { 'zh-CN': '操作', 'en-US': 'Operate' }
}

const VIEW_ACTIONS = new Set(['read', 'list', 'view'])

function pickText(text: ResourceText | undefined, locale: string, fallback: string): string {
  if (!text) return fallback
  return text[locale] ?? text['zh-CN'] ?? text['en-US'] ?? Object.values(text)[0] ?? fallback
}

function humanize(value: string): string {
  return value
    .split(/[-.]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function objectName(object: string, locale: string): string {
  return pickText(OBJECT_NAMES[object], locale, humanize(object))
}

function actionName(action: string, locale: string): string {
  return pickText(ACTION_NAMES[action], locale, humanize(action))
}

function itemName(object: string, action: string, locale: string): string {
  const objectLabel = objectName(object, locale)
  const actionLabel = actionName(action, locale)
  if (locale.startsWith('zh')) {
    if (action === 'list') return `${objectLabel}列表`
    if (action === 'read' || action === 'view') return `查看${objectLabel}`
    if (action === 'create') return `新建${objectLabel}`
    if (action === 'update') return `修改${objectLabel}`
    if (action === 'delete') return `删除${objectLabel}`
    return `${objectLabel}${actionLabel}`
  }
  return `${actionLabel} ${objectLabel}`
}

function grantGroup(
  entries: Array<{ code: string; object: string; action: string }>,
  kind: 'view' | 'operation',
  locale: string
): ResourceCatalogGrantGroup[] {
  if (entries.length === 0) return []
  return [
    {
      group: kind,
      displayName: kind === 'view' ? (locale.startsWith('zh') ? '查看权限' : 'View permissions') : (locale.startsWith('zh') ? '操作权限' : 'Operation permissions'),
      items: entries.map(({ code, object, action }) => ({
        resourceKey: code,
        grantName: code,
        displayName: itemName(object, action, locale)
      }))
    }
  ]
}

function legacyNodes(
  resources: ReadonlyArray<Pick<ResourceDefinition, 'code'>>,
  locale: string
): ResourceCatalogNode[] {
  const groups = new Map<string, Array<{ code: string; object: string; action: string }>>()
  for (const { code } of resources) {
    const [entityPath = code, action = 'view'] = code.split(':')
    const parts = entityPath.split('.')
    const object = parts.at(-1) ?? entityPath
    const domain = parts.length > 1 ? parts.slice(0, -1).join('.') : entityPath
    const list = groups.get(domain) ?? []
    list.push({ code, object, action })
    groups.set(domain, list)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([domain, entries]) => {
      const byObject = new Map<string, typeof entries>()
      for (const entry of entries) {
        const list = byObject.get(entry.object) ?? []
        list.push(entry)
        byObject.set(entry.object, list)
      }
      const children = [...byObject.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([object, objectEntries]) => {
          const view = objectEntries.filter((entry) => VIEW_ACTIONS.has(entry.action))
          const operation = objectEntries.filter((entry) => !VIEW_ACTIONS.has(entry.action))
          return {
            resourceKey: `${domain}.${object}`,
            resourceType: 'MODULE' as const,
            displayName: objectName(object, locale),
            grants: {
              viewGroups: grantGroup(view, 'view', locale),
              operationGroups: grantGroup(operation, 'operation', locale)
            }
          }
        })
      return {
        resourceKey: `domain:${domain}`,
        resourceType: 'MODULE' as const,
        displayName: pickText(DOMAIN_NAMES[domain], locale, humanize(domain)),
        children,
        grants: { viewGroups: [], operationGroups: [] }
      }
    })
}

function declaredNodes(
  declarations: ReadonlyArray<ResourceCatalogDeclaration>,
  locale: string
): ResourceCatalogNode[] {
  return declarations.flatMap((declaration) =>
    declaration.domains.map((domain) => ({
      resourceKey: `domain:${declaration.metadata.catalogId}:${domain.key}`,
      resourceType: 'MODULE' as const,
      displayName: pickText(domain.displayName, locale, domain.key),
      grants: { viewGroups: [], operationGroups: [] },
      children: domain.modules.map((module) => {
        const view = module.resources.filter((entry: ResourceCatalogEntry) => entry.group === 'view')
        const operation = module.resources.filter((entry: ResourceCatalogEntry) => entry.group !== 'view')
        return {
          resourceKey: `module:${declaration.metadata.catalogId}:${domain.key}:${module.key}`,
          resourceType: 'MODULE' as const,
          displayName: pickText(module.displayName, locale, module.key),
          grants: {
            viewGroups: view.length > 0
              ? [{
                  group: 'view',
                  displayName: locale.startsWith('zh') ? '查看权限' : 'View permissions',
                  items: view.map((entry) => ({
                    resourceKey: entry.code,
                    grantName: entry.code,
                    displayName: pickText(entry.displayName, locale, itemName(module.key, 'read', locale))
                  }))
                }]
              : [],
            operationGroups: operation.length > 0
              ? [{
                  group: 'operation',
                  displayName: locale.startsWith('zh') ? '操作权限' : 'Operation permissions',
                  items: operation.map((entry) => ({
                    resourceKey: entry.code,
                    grantName: entry.code,
                    displayName: pickText(entry.displayName, locale, itemName(module.key, 'operate', locale))
                  }))
                }]
              : []
          }
        }
      })
    }))
  )
}

/**
 * Build the permission catalog shown by Pactor's CatalogTree and
 * PermissionGrantPanel. Explicit catalog declarations win; the flat resource
 * list is grouped and localized as a compatibility fallback.
 */
export function buildResourceCatalog(options: {
  resources: ReadonlyArray<Pick<ResourceDefinition, 'code'>>
  declarations?: ReadonlyArray<ResourceCatalogDeclaration>
  locale?: string
}): ResourceCatalogNode[] {
  const locale = options.locale ?? 'zh-CN'
  if (!options.declarations || options.declarations.length === 0) {
    return legacyNodes(options.resources, locale)
  }
  const declaredCodes = new Set(
    options.declarations.flatMap((declaration) =>
      declaration.domains.flatMap((domain) =>
        domain.modules.flatMap((module) => module.resources.map((entry) => entry.code))
      )
    )
  )
  const remaining = options.resources.filter((resource) => !declaredCodes.has(resource.code))
  return [...declaredNodes(options.declarations, locale), ...legacyNodes(remaining, locale)]
}

/**
 * Build an explicit catalog declaration for a framework module's resource set.
 * Built-in Admin/Portal resources use this so their names and domains are part
 * of the frozen contribution catalog instead of relying on UI fallbacks.
 */
export function createResourceCatalogDeclaration(options: {
  catalogId: string
  version: string
  displayName: ResourceText
  description?: ResourceText
  resources: ReadonlyArray<Pick<ResourceDefinition, 'code'>>
}): ResourceCatalogDeclaration {
  const groups = new Map<string, Array<{ code: string; object: string; action: string }>>()
  for (const { code } of options.resources) {
    const [entityPath = code, action = 'view'] = code.split(':')
    const parts = entityPath.split('.')
    const object = parts.at(-1) ?? entityPath
    const domain = parts.length > 1 ? parts.slice(0, -1).join('.') : entityPath
    const list = groups.get(domain) ?? []
    list.push({ code, object, action })
    groups.set(domain, list)
  }

  return {
    apiVersion: 'comlino.resources/v1',
    kind: 'ResourceCatalog',
    metadata: {
      catalogId: options.catalogId,
      version: options.version,
      displayName: options.displayName,
      ...(options.description !== undefined ? { description: options.description } : {})
    },
    domains: [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([domain, entries], domainIndex) => {
        const byObject = new Map<string, typeof entries>()
        for (const entry of entries) {
          const list = byObject.get(entry.object) ?? []
          list.push(entry)
          byObject.set(entry.object, list)
        }
        return {
          key: domain,
          displayName: DOMAIN_NAMES[domain] ?? { 'zh-CN': humanize(domain), 'en-US': humanize(domain) },
          orderIndex: (domainIndex + 1) * 10,
          modules: [...byObject.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([object, objectEntries], moduleIndex) => ({
              key: object,
              displayName: OBJECT_NAMES[object] ?? { 'zh-CN': humanize(object), 'en-US': humanize(object) },
              orderIndex: (moduleIndex + 1) * 10,
              resources: objectEntries
                .sort((a, b) => a.action.localeCompare(b.action))
                .map(({ code, action }, resourceIndex) => ({
                  code,
                  displayName: {
                    'zh-CN': itemName(object, action, 'zh-CN'),
                    'en-US': itemName(object, action, 'en-US')
                  },
                  group: VIEW_ACTIONS.has(action) ? ('view' as const) : ('operation' as const),
                  orderIndex: (resourceIndex + 1) * 10
                }))
            }))
        }
      })
  }
}

/** Keep only catalog entries whose resource code is actually contributed for this realm. */
export function filterResourceCatalog(
  declaration: ResourceCatalogDeclaration,
  codes: ReadonlySet<string>
): ResourceCatalogDeclaration {
  return {
    ...declaration,
    domains: declaration.domains
      .map((domain) => ({
        ...domain,
        modules: domain.modules
          .map((module) => ({
            ...module,
            resources: module.resources.filter((resource) => codes.has(resource.code))
          }))
          .filter((module) => module.resources.length > 0)
      }))
      .filter((domain) => domain.modules.length > 0)
  }
}
