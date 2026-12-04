# @comlino/console

## 功能

共享企业领域实现，Admin 与 Portal 复用同一套领域核心：

| 领域 | 服务 / 组件 | 主要能力 |
|---|---|---|
| `identity` | `IdentityService` / `ctx.identity` | 注册、登录、Session、密码修改、API Key、AuthProvider |
| `iam` | `IamService` / `ctx.iam` | 角色、Grant、Scoped Binding、DataPolicy、`AuthorizationPort` 实现 |
| `resource` | `ResourceService` / `ctx.resources` | 从贡献同步资源目录，active/inactive/revision |
| `navigation` | `NavigationService` / `ctx.navigation` | 默认菜单同步、覆盖、按有效资源过滤 |
| `dictionary` | `DictionaryService` / `ctx.dictionaries` | 字典定义同步、租户覆盖、编码/多语言 |
| `settings` | `SettingsService` / `ctx.settings` | 定义、application/tenant/user 优先级、security floor |
| `tenant` | `TenantService` / `ctx.tenants` | 创建租户、owner membership、owner 角色、邀请、停用、转移 |
| `organization` | `OrganizationService` / `ctx.organizations` | 组织树、成员 |
| `workspace` | `WorkspaceService` / `ctx.workspaces` | 工作空间 |
| `project` | `ProjectService` / `ctx.projects` | 项目 |
| `audit` | `AuditService` / `ctx.audit` | 操作/登录/安全事件、幂等、查询、CSV 导出、AuditPort |
| `file` | `FileService` / `ctx.files` | 上传/下载/删除/列表，对象 key 隔离，失败清理 |

同时提供：

- `consoleContributionSource(realm)`：资源、状态码、消息、设置、字典、导航、页面、Module。
- `consoleEntities(realm)`：Admin/Portal 所需的全部 MikroORM 实体。
- `createOwnerInitializer(snapshot, appId)`：租户创建时原子创建 owner 角色/Grant/Binding。
- `createConsoleComponents(...)`：领域组件集合。
- `createConsolePreset(realm, options)`：组件 + entities + contribution source。

## 使用

### 直接使用服务

```ts
const identity = ctx.get('identity')
const user = await identity.register({
  username: 'alice',
  password: 'correct horse battery',
  displayName: 'Alice'
})
const login = await identity.login({ username: 'alice', password: 'correct horse battery' })

const iam = ctx.get('iam')
const role = await iam.createRole({ tenantId: 't1', code: 'auditor', name: 'Auditor' })
await iam.setGrants(role.id, [{ resourceKey: 'iam.role:list' }])
await iam.createBinding({
  roleId: role.id,
  subjectType: 'membership',
  subjectId: 'm1',
  scope: { type: 'tenant', tenantId: 't1' }
})
```

### 挂载到应用

```ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent } from '@comlino/service'
import {
  consoleContributionSource,
  consoleEntities,
  createConsoleComponents
} from '@comlino/console'

const app = new ComlinoApplication({
  applicationId: 'my-app',
  realm: 'portal',
  target: 'portal',
  config,
  sources: [consoleContributionSource('portal')],
  components: [
    ...createConsoleComponents({ applicationId: 'my-app', realm: 'portal' }),
    apiComponent(),
    httpComponent({
      listen: true,
      after: [
        'identity', 'iam', 'tenants', 'resources', 'navigation', 'dictionaries',
        'settings', 'organizations', 'workspaces', 'projects', 'audit', 'files'
      ]
    })
  ],
  core: {
    database: { entities: consoleEntities('portal') },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})
```

`createConsoleComponents` 只包含领域组件，不包含 HTTP/API。完整应用建议直接使用
`@comlino/portal` 或 `@comlino/admin` 的 preset；它们会自动加入 `apiComponent`、
`webComponent`、`httpComponent`。

### 贡献内容

`consoleContributionSource(realm)` 在启动前声明：

- 资源：`iam.*`、`tenant.*`、`organization.*`、`audit.*`、`cm.file:*` 等。
- 设置：分页大小、文件上限（security floor）、默认 locale。
- 字典：记录状态、成员状态。
- 导航：首页、角色权限、租户、审计、文件、设置、字典。
- 页面：`console.home`。
- Module：`@comlino/ui-console`。

这些贡献由 `ComlinoApplication` 在启动前冻结，资源同步进 `cm_resource`，导航/字典同步后
菜单按 IAM 有效资源过滤。

### 租户 owner 初始化

`createConsoleComponents` 默认使用 `createOwnerInitializer(snapshot, appId)`：

```text
tenant 创建事务
  ├─ TenantRecord
  ├─ owner Membership
  ├─ per-tenant owner Role
  ├─ 所有 portal 资源的 ALLOW Grant
  └─ membership scope 的 RoleBinding
```

整个过程在同一事务内；失败不会留下半初始化租户。

## 内置 HTTP 接口

| 前缀 | 说明 |
|---|---|
| `/api/auth/*` | 注册、登录、登出、me、sessions、密码、API Key |
| `/api/iam/*` | 角色、Grant、Binding、资源目录 |
| `/api/tenants/*` | 租户、成员、邀请、转移、停用 |
| `/api/organizations/*` | 组织树、成员 |
| `/api/workspaces/*`、`/api/workspaces/:id/projects` | 空间/项目 |
| `/api/system/navigation` | 菜单 |
| `/api/system/dictionaries` | 字典 |
| `/api/system/settings`、`/api/profile/preferences` | 设置/用户偏好 |
| `/api/audit/*` | 操作/登录审计、CSV |
| `/api/files/*` | 文件上传/下载/删除/列表 |

所有接口通过 `ApiRegistry` 注册并声明访问资源；不会直接注册 Fastify 路由。

## 测试

```bash
pnpm vitest run packages/console/test
```

覆盖注册/登录、租户 owner 授权、跨租户隔离、IAM/导航/设置/字典、组织/空间/项目、
审计幂等、文件上传下载删除。
