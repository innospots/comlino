# @comlino/portal

`@comlino/portal` 是 **Portal 端的应用 preset**。

它不是新的框架，也不是一套 UI，而是把 Portal 需要的组件预先组合好：

- Portal 身份域：注册、登录、Session
- 租户、成员、邀请、owner
- IAM 角色、资源授权、Scope
- 工作空间、项目
- 菜单、字典、设置、审计
- Pactor Web 运行时
- Fastify HTTP 服务和运行时 API

一句话：

> **`createPortalPreset()` 返回“Portal 应用需要的一组组件、实体和贡献”，
> 真正的配置、数据库、安全、扩展和前端 UI 仍由应用提供。**

> **实现状态**
>
> `createPortalPreset()` 现在支持 `profile`、`capabilities` 和 `tenant` 配置：
>
> - `saas`：多租户 + workspace + project + TenantProfile
> - `single`：固定 tenant + workspace + TenantProfile
> - `personal`：个人 tenant + TenantProfile
> - `custom`：显式组合能力
>
> 不传 `profile` 时仍使用完整兼容装配（tenant/workspace/project）。

---

## 1. 先看它解决什么问题

如果不用 preset，一个 Portal 应用需要手动组装：

```text
Console 领域组件
+ Portal 的 Console 贡献
+ Portal 的 ORM 实体
+ API Registry
+ Pactor Web
+ Fastify HTTP
+ 启动顺序和依赖
```

`createPortalPreset()` 把这些重复工作收拢到一处：

```ts
const preset = createPortalPreset({
  applicationId: 'example-saas',
  listen: true
})
```

得到：

```ts
preset.components // 所有 Cordis 组件
preset.entities   // Portal 需要的 ORM 实体
preset.source     // Portal contribution source
```

---

## 2. 它包含什么

### 2.1 组件

| 组件 | 作用 |
|---|---|
| Console Portal 领域 | identity、IAM、tenant、resource、navigation、dictionary、settings、workspace、project、audit |
| `apiComponent()` | 提供 `ctx.api`，注册 API 声明 |
| `webComponent()` | Pactor sitemap、页面、fragment、module |
| `httpComponent()` | Fastify 监听、认证、授权、校验、Result、静态资源 |

Portal 的资源目录描述在 `resource-catalog.yaml`，按领域、功能对象和资源操作声明
中英文名称。应用启动入口读取它并传给 `createPortalPreset({ resourceCatalogs })`；
扩展自身的 `resource-catalog.yaml` 随扩展制品加载后合并。

`httpComponent` 默认：

- `after: ['web', ...console services]`，确保领域和 Web 先启动；
- `multipart: true`，支持文件上传；
- `authService: 'identity'`；
- `authorizationService: 'iam'`；
- `auditService: 'audit'`，HTTP 路由审计使用 Console AuditPort。

### 2.2 实体

`preset.entities` 包含 Portal 需要的 Console 实体：

```ts
consoleEntities('portal', portalRealmEntities, capabilities)
```

基础能力包括：

- Portal 用户、凭证、Session
- Portal 角色和 RoleBinding
- Grant、FieldPolicy
- Tenant、Membership、Invitation
- Resource、Navigation、Dictionary、Setting
- Audit

`workspace`、`project`、`tenantProfile` 仅在对应能力启用时加入。

### 2.3 贡献

`preset.source` 来自：

```ts
portalContributionSource()
```

声明：

- 状态码和消息
- 资源目录
- 设置和字典
- 默认菜单
- `console.home` 页面
- `@comlino/ui-shared`（公共首页/错误页）与 `@comlino/ui-portal` Module

贡献会在应用启动前冻结，资源/菜单/字典同步到数据库。

### 2.4 当前 preset 与目标 preset 的区别

| 能力 | 不传 profile | profile 配置 |
|---|---|---|
| 身份/IAM | 包含 | 包含 |
| Tenant | 包含 | 按模式启用 |
| Workspace | 包含 | 可选 |
| Project | 包含 | 可选 |
| TenantProfile | 不启用 | 可选，个人/团队/组织都可使用 |
| 能力组合 | 未传 | `profile` 或 `capabilities` |

### 2.5 能力组合

配置示例：

```ts
createPortalPreset({
  applicationId: 'my-app',
  profile: 'single',
  tenant: {
    code: 'default',
    name: 'My Team',
    type: 'TEAM'
  },
  capabilities: {
    tenantProfile: true,     // 个人/团队/组织都可以有资料
    workspace: true,
    project: false
  }
})
```

能力说明：

| 能力 | 说明 |
|---|---|
| `profile` / `capabilities.tenantMode` | `personal`、`single`、`multi` |
| `tenantProfile` | Tenant 的 1:1 资料扩展，不是 Scope |
| `workspace` | 是否装配工作空间组件/表/路由 |
| `project` | 是否装配项目组件/表/路由 |

原则：

- Tenant 仍是唯一稳定的数据隔离边界；
- `ORGANIZATION`/`ENTERPRISE` 只是 TenantType 元数据；机构/企业资料放在 TenantProfile；
- 所有 `TenantType` 元数据共用同一个 Tenant 模型；
- 不启用的能力不创建对应组件、实体、菜单和路由。

---

## 3. 它不包含什么

| 不包含 | 由谁提供 |
|---|---|
| 配置加载 | `@comlino/core` 的 `bootstrapApplication` 或 `ConfigService` |
| 数据库连接/迁移 | `@comlino/core` + `comlino db migrate` |
| 日志、i18n、安全、存储 | `@comlino/core` 标准组件 |
| Admin 领域 | `@comlino/admin`，Portal 不 import Admin |
| 前端页面/UI | `@comlino/ui-portal` + Pactor |
| 扩展加载 | `@comlino/extensions` 的 `loadDeployment()` |
| 生产建表 | 独立 migration job |

Portal 只负责 **Portal 的组件组合**。

---

## 4. 快速开始

### 4.1 推荐：`bootstrapApplication`

```ts
import { bootstrapApplication } from '@comlino/core'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({
  applicationId: 'example-saas',
  listen: true,
  docs: { enabled: true, title: 'Portal API' }
})

const app = await bootstrapApplication({
  root: process.cwd(),
  target: 'portal',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: {
      entities: preset.entities
    },
    security: {
      keyProvider: {
        type: 'environment',
        reference: 'COMLINO_MASTER_KEY'
      },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})
```

`bootstrapApplication` 会：

1. 读取 `application.yaml` / `application.<profile>.yaml`；
2. 创建 `ComlinoApplication`；
3. 收集 contribution；
4. 启动组件；
5. 建立 readiness。

### 4.2 手动装配

```ts
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'

const appRoot = process.cwd()
const config = await loadApplicationConfig({ root: appRoot })

const preset = createPortalPreset({
  applicationId: config.application.id,
  listen: true
})

const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'portal',
  target: 'portal',
  config: new ConfigService(config, appRoot),
  sources: [preset.source],
  components: preset.components,
  core: {
    database: {
      entities: preset.entities
    },
    security: {
      keyProvider: {
        type: 'environment',
        reference: 'COMLINO_MASTER_KEY'
      },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})

await app.start()
```

---

## 5. 如何和扩展一起使用

Portal 本身不加载扩展。扩展由应用在启动前加载：

```ts
import { loadDeployment } from '@comlino/extensions'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({
  applicationId: config.application.id,
  listen: true
})

const deployment = await loadDeployment({
  root: process.cwd(),
  target: 'portal',
  database: config.database?.driver ?? 'sqlite',
  allowUnsigned: true // 仅开发
})

const app = new ComlinoApplication({
  // ...
  sources: [
    preset.source,
    ...deployment.sources
  ],
  components: [
    ...preset.components,
    ...deployment.components
  ],
  core: {
    database: {
      entities: preset.entities
    }
  }
})
```

说明：

- `deployment.sources` 追加扩展的资源、页面、菜单等贡献；
- `deployment.components` 追加扩展的运行组件；
- 扩展实体通过 contribution snapshot 自动加入 ORM；
- Portal 主工程不需要 import 扩展源码。

---

## 6. Portal 的业务流程

Portal 的业务能力来自 `@comlino/console`，preset 只负责装配。

### 6.1 注册和登录

```http
POST /api/auth/register/otp
POST /api/auth/register
POST /api/auth/login
```

`POST /api/auth/register` 输入 `{ username?, email?, phone?, code?, password, displayName?, locale?, timezone? }`：
`username`/`email`/`phone` 至少提供一个，`email` 与 `phone` 单次最多提供一个；未提供 `username` 时规范化后的邮箱或手机号同时作为账号标识，登录时在 `username` 字段传邮箱/手机号即可。
开启 `security.otp.enabled` 后，提供 `email`/`phone` 时必须先调用 `POST /api/auth/register/otp` 获取验证码并在注册时携带 `code`（缺失 `CONSOLE.OTP_REQUIRED`、错误 `CONSOLE.OTP_INVALID`）；仅用用户名注册无需验证码，响应 `contactBindingRequired=true`。

Portal 专属实现位于 `packages/portal/src/identity/`：`PortalRegistrationService`（`requestOtp` + `register`）、
`PortalContactBindingService`（`sendCode` + `bind`）、`PortalPasswordResetService`（`requestReset` + `resetPassword`），
分别使用 `ptl_user`/`ptl_credential`/`ptl_session` 及对应 `portal-*-repository.ts`；公共能力（`OtpService`、
`PasswordResetService`、`ContactBindingService`、`IdentityRegistrationService`）来自 `@comlino/console`。

已登录用户的联系方式绑定与忘记密码端点（Portal 与 Admin 均注册）：

```http
POST /api/auth/contact/otp      { email | phone }
POST /api/auth/contact/bind     { email | phone, code? }
POST /api/auth/password/forgot  { email | phone }
POST /api/auth/password/reset   { email | phone, code, newPassword }
```

- `contact/otp` 与 `contact/bind` 需要 `authenticated`；开启 `security.otp.enabled` 时 `bind` 必须携带验证码，关闭时省略 `code` 直接绑定。
- `password/forgot` 对未知标识、停用用户、冷却期统一返回 `{ accepted: true }`；`password/reset` 校验 `email/phone + code`（`purpose=password_reset`），成功后撤销全部会话、不自动登录；错误统一返回 `400 CONSOLE.OTP_INVALID`。
- 验证码通过 `identity.otp.send` 事件由外部扩展发送；框架不内置邮件/短信通道。
- 配置项 `security.otp`：`enabled` 默认 `false`（关闭时注册/绑定不强制验证码，密码重置仍强制），`ttlSeconds` 默认 900、`resendIntervalSeconds` 默认 60、`maxAttempts` 默认 5；`codeFormat` 设置默认规格（`numeric-4`/`numeric-6`/`numeric-8`/`alphanumeric-6`/`alphanumeric-8`/`token`），`codeFormats` 按用途（`register`/`password_reset`/`bind_email`/`bind_phone`）覆盖，邮件密码重置链接默认保持 `token`。

登录成功后返回 Session token、CSRF token 和 `dataScope`；若用户仅有一个 ACTIVE 租户
成员关系，登录默认选中该租户并下发作用域 cookie 镜像，否则数据域为 `none`。请求使用：

```http
Authorization: Bearer <token>
```

或 Cookie `comlino_session`（默认名；可通过 `security.cookie.names.session` 覆盖）。

### 6.2 创建租户

```http
POST /api/tenants
```

仅在 `multi` 模式开放；`personal` / `single` 模式下该接口返回 404。
已登录用户可以创建租户。服务会在同一个事务中：

```text
创建 Tenant
创建 owner Membership
创建 owner Role
给 owner 授予 Portal 资源
创建 owner RoleBinding
```

失败会整体回滚。

### 6.3 选择租户/空间/项目

浏览器里通过一个接口切换，服务端先经 `ScopeAccessHandler` 校验归属，再同时更新
**服务端 session 数据域**（权威）和浏览器 cookie 镜像：

```http
POST /api/auth/scope
Content-Type: application/json
x-comlino-csrf: <comlino_csrf>

{"tenantId":"t1","workspaceId":"w1","projectId":"p1"}
```

之后每个请求浏览器会自动带上镜像 cookie（服务端仍以 session 为准）：

```http
Cookie: comlino_tenant=t1; comlino_workspace=w1; comlino_project=p1
```

上述为默认名称；`security.cookie.names` 的 `session`/`csrf`/`tenant`/`workspace`/`project`
可分别覆盖，省略项仍使用 `comlino_*` 默认值。Admin 与 Portal 部署在同一主机不同端口时
Cookie 会共享（浏览器 Cookie 不区分端口），应为两端配置不同名称。浏览器入口通过
`loadRuntimeCookieNames()` 从 `GET /api/runtime-config` 读取并应用这些名称。

- 选择不放进 URL，`?tenantId=` 等查询参数永远不参与作用域解析；`comlino_tenant` 等
  cookie 只用于前端显示和旧会话兼容，手改 cookie 不会改变 session 数据域。
- 请求体里缺省的层级会被清除，所以从 project 切回 tenant 不会留下旧的 workspace。
- 切换成功后 session 保存 `tenant_id`/`workspace_id`/`project_id` 并递增
  `scope_version`，响应返回 `scope`、`dataScope`、`scopeVersion` 和新 cookie；普通响应
  带 `x-comlino-scope-version`。

写入前服务端会校验：

- 用户是否是该 tenant 的 active member；
- workspace 是否属于该 tenant，project 是否属于该 workspace；
- 校验失败返回 404（不泄漏租户/空间是否存在），且 session/cookie 都不改变。

Portal 业务路由声明 `dataScope`（`tenant` / `workspace` / `project`），在资源授权前由
`ScopeAccessHandler` 再次校验归属并签发带 brand 的 `VerifiedDataScope`；Portal 未选择
数据域时解析为 `none`（fail closed）。程序化调用仍可用 header，默认
`security.scopeHeaders: any` 兼容；生产推荐设为 `service-only`，此时只有 service/system
身份能用 `x-comlino-*` 作用域 header：

```http
x-comlino-scope: tenant:t1
x-comlino-tenant: t1
```

数据访问层由实体继承决定数据域：请求级业务用 `DataRepository` 配合
`VerifiedDataScope` 强制过滤和填充归属字段，全局表用 `globalRepository` 显式过滤。

客户端（包括手改 cookie）不能自己声明一个 tenant 就获得权限；IAM 仍会校验角色绑定、
资源授权和字段策略。

### 6.4 邀请和成员

```http
POST /api/tenants/:id/invitations
POST /api/invitations/accept
```

邀请 token 的哈希写入数据库，接受时校验过期时间和状态。

### 6.5 owner

```http
POST /api/tenants/:id/owner
```

可以转移 owner；不能移除最后一个 owner。

### 6.6 Tenant 模式和 TenantProfile（已实现能力）

通过 `profile` / `capabilities` 选择租户模式；不传 profile 时保留旧的完整兼容装配。

#### personal

```text
User
  └─ Personal Tenant
       ├─ Owner Membership
       └─ TenantProfile（basic）
```

注册时自动创建个人 Tenant，不展示租户创建/切换。

#### single

```text
Deployment
  └─ Fixed Tenant
       ├─ 所有用户自动成为成员
       └─ TenantProfile（basic）
```

整个部署只有一个固定 Tenant。首次注册时幂等创建（不是应用启动时建表/建租户），
后续用户自动加入；不提供租户创建和切换。首个注册用户成为 owner，后续成员默认
只有 membership，角色授权仍需配置。

#### multi

```text
Tenant A
Tenant B
Tenant C
```

保留当前多租户 SaaS 流程：用户创建/加入/切换租户。

#### TenantProfile

`TenantProfile` 是所有 Tenant 类型通用的可选 1:1 资料，不是组织专属：

```text
ptl_tenant_profile
  tenantId
  displayName
  avatar
  description
  contactName
  contactEmail
  locale
  timezone
  metadataJson
  legalName        nullable
  registrationNo   nullable
  industry         nullable
  address          nullable
```

- `PERSONAL`：displayName/avatar；
- `TEAM`：团队名称、简介；
- `ORGANIZATION` / `ENTERPRISE`：法人名称、注册号、行业、地址；
- `OTHER`：通用字段或 metadata。

`personal` 和 `single` 在用户注册/登录时只做 `ensure`：仅当资料不存在时用用户
displayName 初始化，已有资料不会被登录覆盖。

---

## 7. 配置项

`createPortalPreset()` 的配置：

| 选项 | 默认 | 说明 |
|---|---|---|
| `applicationId` | 必填 | 必须和 `config.application.id` 一致 |
| `listen` | `true` | 是否启动 HTTP 监听 |
| `docs` | 未开启 | OpenAPI/docs 路由 |
| `multipart` | `true` | 是否启用文件上传解析 |
| `csrf` | 未配置 | Cookie 请求的 CSRF 校验器 |
| `bodyLimit` | HTTP 默认 | 请求体大小限制 |
| `tenantInitializer` | Console owner initializer | 自定义租户初始化 |
| `profile` | 未设置 | `saas` / `single` / `personal` / `custom` |
| `capabilities` | 由 profile 决定 | 显式能力覆盖；`custom` 未声明的可选模块默认关闭 |
| `tenant` | 未设置 | single 模式固定 tenant 配置 |

#### profile 配置

| 选项 | 说明 |
|---|---|
| `capabilities.tenantMode` | `personal` / `single` / `multi` |
| `tenant.code` | single 模式的固定 Tenant code |
| `tenant.name` | single 模式的固定 Tenant 名称 |
| `tenant.type` | `PERSONAL` / `TEAM` / `ORGANIZATION` / `ENTERPRISE` / `OTHER` |
| `capabilities.tenantProfile` | 是否启用 TenantProfile |
| `capabilities.workspace` | 是否启用 workspace |
| `capabilities.project` | 是否启用 project |

### 7.1 必要配置

Portal preset 会挂载 `webComponent`，所以应用配置必须包含：

```yaml
web:
  enabled: true
  mode: development
  resourceRoot: ./apps/portal/src/server/yaml
  publicRoot: ./apps/portal/public
  hmr: false
  modules: []
```

`resourceRoot` 不存在时，`webComponent` 会拒绝启动。

### 7.2 生产配置

- `web.hmr: false`
- Cookie `secure: true`
- 使用独立 `PORTAL_AUTH_KEY`
- 使用独立数据库账号
- 不在生产使用 `createSchema: true`
- 由独立 migration job 执行 `comlino db migrate`

---

## 8. 对接方式

### 8.1 和 Admin 共用数据库

可以共享同一个物理数据库，但必须：

- 使用不同进程；
- 使用不同 `realm`；
- 使用不同身份域；
- 使用不同 Auth Key；
- 使用不同数据库账号；
- 不共享内存 pool、Token 或 Session。

Portal 进程只装配 Portal 组件；不要在一个进程里同时启动 Admin preset。

### 8.2 和 Pactor 对接

`webComponent()` 提供：

```text
GET /api/sitemap       聚合 sitemap（app/user/permissions/pages/menus/layouts/auth）
GET /api/pages/:id     PageResource 信封（页级独立授权）
GET /api/fragments/:id FragmentResource 信封
```

Pactor 客户端通过 `/api/sitemap` 获得用户、权限、菜单、语言与布局；
服务端 YAML 不会作为静态文件暴露。

### 8.3 和扩展对接

```ts
sources: [preset.source, ...deployment.sources]
components: [...preset.components, ...deployment.components]
```

扩展的资源、菜单、页面和 API 会自动加入，不需要改 Portal 主工程。

### 8.4 和自定义领域对接

可以在 Portal preset 外追加组件：

```ts
components: [
  ...preset.components,
  myCrmComponent()
]
```

但不要重复添加：

- `apiComponent()`
- `webComponent()`
- `httpComponent()`

它们已经包含在 `preset.components` 中。

---

## 9. 自定义租户初始化

默认 owner initializer 会授予所有 Portal 资源，但排除 `operations.*` 兼容运营资源。

需要额外初始化时：

```ts
const preset = createPortalPreset({
  applicationId: 'my-app',
  tenantInitializer: {
    async required(context, input) {
      // 与租户创建同事务；通过 context.db.boundaryRepository(...) 访问数据；不能调用远程服务
    },
    async optional(input) {
      // 事务提交后执行；必须幂等
    }
  }
})
```

注意：

- `required` 失败会导致租户创建回滚；
- `optional` 失败不会回滚租户，但必须可重试；
- 如果需要自定义 owner 转移的 IAM 行为，实现 `transferOwner(context, input)`，否则 owner RoleBinding 不会自动迁移；
- 不要在 `required` / `transferOwner` 中调用远程 HTTP 服务。

---

## 10. 引用方式

包只有一个根入口：

```ts
import { createPortalPreset } from '@comlino/portal'
```

也可以引用类型：

```ts
import type {
  PortalPreset,
  PortalPresetOptions
} from '@comlino/portal'
```

不提供 `@comlino/portal/xxx` 子路径；Portal 是组合层，不是领域包。

---

## 11. 模块与依赖

```text
@comlino/portal
  ├─ @comlino/console   Portal 领域组件/实体/贡献
  ├─ @comlino/service   API Registry + Fastify HTTP
  ├─ @comlino/web       Pactor 运行时
  └─ @comlino/core      应用、配置、数据库、日志、安全
```

`@comlino/portal` 不直接包含：

- Admin 领域代码；
- React/Pactor 客户端；
- 数据库迁移执行器；
- 扩展安装/解析器。

---

## 12. 测试

```bash
pnpm vitest run packages/portal/test
pnpm vitest run packages/console/test
pnpm vitest run tests/plugin-integration.test.ts
```

`packages/portal/test` 覆盖：

- 默认完整兼容装配；
- `personal` / `single` / `saas` profile 的组件和实体过滤；
- `custom` profile 的显式最小默认值和显式覆盖；
- personal 注册自动创建 tenant/profile，登录不会覆盖用户自定义 profile；
- single 固定 tenant 幂等 provision、后续成员加入和基础 profile 保持。

Console/集成测试继续覆盖：

- 注册/登录；
- 创建租户和 owner 授权；
- 跨租户隔离；
- 扩展安装后路由访问；
- 未认证拒绝。

---

## 13. 当前边界

1. Portal preset 只组合 Portal 端；不要用它启动 Admin。
2. 一个 Portal 应用只有一个 HTTP 监听；`listen: false` 仅用于测试。
3. `preset.components` 已包含 API/Web/HTTP，不要重复添加。
4. `bootstrapApplication` 的 `applicationId` 来自配置；preset 的 `applicationId` 必须与之一致。
5. Portal 不执行迁移；生产建表由独立 migration job 完成。
6. Portal 不加载扩展；扩展由应用在启动前通过 `loadDeployment` 加载。
7. 前端 UI 不在本包；页面资源由 `webComponent` 和 Pactor 提供。
8. 默认 owner 初始化器授予所有 Portal 资源；如需收紧权限，应替换 `tenantInitializer`。
9. 多进程共享数据库时，不共享 Session、Token、内存缓存或数据库连接池。
10. 生产不要开启 `web.hmr` 或使用未签名扩展。
11. 不传 `profile` 时仍保留完整兼容装配。
12. `workspace`/`project` 按 profile 启用。
13. TenantProfile 已实现，但只在启用 `tenantProfile` 时注册实体/路由。
14. personal/single 模式已实现自动 provision；single 的后续成员默认只加入 membership，角色授权仍需配置。

---

## 14. 常见问题

### “Portal 是 UI 吗？”

不是。Portal 是应用组合层；UI 在 `@comlino/ui-portal` / Pactor。

### “Portal 包含 Admin 吗？”

不包含。Admin 使用 `@comlino/admin`，两端应作为独立进程部署。

### “Portal 会自动建表吗？”

开发环境的示例可能使用 `createSchema`；生产必须使用迁移任务。

### “Portal 会自动加载扩展吗？”

不会。应用需要调用 `loadDeployment()`，再把 `sources` 和 `components` 合并。

### “Portal 有自己的用户表吗？”

有 Portal realm 的用户/凭证/Session 表；不会和 Admin 共用身份域。

### “Portal 能改配置吗？”

能读取 Console 设置，但配置加载、环境变量和 Secret 仍由 `@comlino/core` 管理。

### “单团队模式需要多个租户吗？”

不需要。使用 `profile: 'single'`，整个部署固定一个 Tenant。

### “个人产品也需要 Tenant 吗？”

需要。个人产品使用 `profile: 'personal'`，每个用户自动拥有一个个人 Tenant；底层仍是统一隔离模型。

### “现在能直接用 personal/single 配置吗？”

可以，使用 `profile: 'personal'` 或 `profile: 'single'`；不传 profile 时仍是旧的完整兼容装配。


## Optional bootstrap files

`bootstrapPortal(ctx, { root, tenantMode })` reads, when present:

```text
<root>/config/bootstrap/roles.yaml
<root>/config/bootstrap/users.yaml
```

Users go through the normal registration pipeline, so personal/single tenant and
profile provisioning still run. Portal roles are tenant-scoped: each declared
role is created inside every bootstrapped user's tenant, then bound to that user
at tenant scope. `administrator: true` grants every resource targeting `portal`.

Example:

```yaml
roles:
  - roleCode: portal_user
    roleName: Portal User
    resources: [example.profile.preference:read]
users:
  enabled: true
  users:
    - loginName: alice
      password: Passw0rd!123
      roleCodes: [portal_user]
```

`resources` uses Comlino flat resource codes (for example `iam.role:list`).
The reference project's `domain/module/grantGroups` shape must be mapped to the
actual resource codes registered by this application.
