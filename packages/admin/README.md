# @comlino/admin

`@comlino/admin` 是 **Admin 运营端的应用 preset**。

它不是 UI，也不是 Portal 的另一份实现，而是把 Admin 需要的服务组合好：

- Admin 身份域：运营人员登录、Session
- Admin IAM：运营角色、Grant、Binding
- 受控运营接口：租户、Portal 用户、Portal 审计
- 共享 Console 领域：资源、菜单、设置、字典、审计等
- Pactor Web 运行时
- Fastify HTTP 服务

一句话：

> **Admin 是独立运营身份域 + 对 Portal 数据的受控运营视图，不是 Portal 的管理员账号。**

---

## 1. Admin 和 Portal 的关系

```text
Admin 进程                          Portal 进程
adm_user / adm_role                 ptl_user / ptl_role
adm_session                         ptl_session
        │                                  │
        └──────── 共享物理数据库 ──────────┘
                           │
                     ptl_tenant / ptl_*
```

规则：

- Admin 用户不是 Portal 用户；
- Admin Token 不能访问 Portal；
- Portal Token 不能访问 Admin；
- 两端使用不同 `authKeyRef`；
- 两端同主机不同端口部署时 Cookie 会共享（Cookie 不区分端口），应通过各自的
  `security.cookie.names` 配置不同 `session`/`csrf`/`tenant`/`workspace`/`project`
  名称；省略项使用 `comlino_*` 默认值；
- 两端应使用不同数据库账号；
- Admin 不通过 Portal HTTP 调用数据；
- Admin 通过共享 Console 领域服务或 Console 中的共享 Portal 实体读取数据；
- `@comlino/admin` 不依赖 `@comlino/portal`。

更详细的身份差异见 `@comlino/console` 的 README。

---

## 2. 它包含什么

### 2.1 Admin 接口和共享领域

Admin 的路由、请求 Schema 和资源清单定义在本包。当前 Admin 接口统一使用 `admin.*` 资源，例如 `admin.iam.role:list`、`admin.tenant.tenant:list`。`operations.*` 仅作为历史兼容别名识别；新增代码和授权保存规范资源码。

资源目录描述在 `resource-catalog.yaml`：它按领域、功能对象和资源操作声明中英文名称，
由应用启动入口读取并传给 `createAdminPreset({ resourceCatalogs })`。扩展自身的
`resource-catalog.yaml` 随扩展制品加载，二者在权限目录中合并。

Admin 用户由受控启动流程创建，公开自助注册由 Portal 提供。

## 强制改密与密码重置

Admin 提供强制改密链路：

- `bootstrapAdmin()` 创建的默认密码用户默认带 `passwordChangeRequired = true`；
  `users.yaml` 中的 `requirePasswordChange: false` 仅用于受控自动化/测试夹具，已有用户不会因
  重复 bootstrap 被覆盖密码或标记。
- 新增 `POST /api/iam/users`（资源 `admin.iam.user:create`，system）：创建 Admin 用户，支持初始密码与 `roleIds` 角色绑定；用户与角色绑定在同一事务内完成，失败整体回滚，新用户首次登录强制改密。
- `POST /api/iam/users/:id/reset-password`（资源 `admin.iam.user:reset-password`，system）
  由管理员重置其他管理员密码：省略/留空 `password` 时服务端生成一次性随机临时密码并只返回一次；
  提供 `password` 时按手动设置的临时密码生效（至少 8 位、不能与当前密码相同）；两种情况都写入
  7 天有效的 `credential.expiresAt`、设置强制改密标记并吊销目标用户全部 Session；不能重置自己或停用
  用户。
- 登录响应与 `GET /api/auth/me` 返回 `passwordChangeRequired` / `passwordExpired`；受限会话
  只可访问 `/api/auth/*` 恢复所需接口与改密页，其他 API 返回 `AUTH.PASSWORD_CHANGE_REQUIRED`。
- 改密成功后清除标记与过期时间、吊销全部 Session、清除 cookie，用户必须使用新密码重新登录。
- `credential.expiresAt` 为空表示永不过期；非空时到期后不能进入系统业务页面/API，只能进入
  改密页重置密码。
- 客户端页面：`@comlino/ui-admin` 的 `comlino.admin.change-password`（应用 sitemap 挂到
  `/change-password`，layout 建议 `login`）；登录页根据响应跳转，壳层通过 `/api/auth/me`
  和 `AUTH.PASSWORD_CHANGE_REQUIRED` 错误恢复；`web.passwordChangePageId` 可覆盖改密页 id。

## Admin 用户类型与预留 Realm

`adm_user` 提供两个用于用户划分和后续范围域预留的字段，均带索引：

- `userType`（列 `user_type`，varchar(32)，非空，默认 `opt`，索引 `adm_user_user_type_index`）：用户类型，框架不限定取值，由使用端自由设定；默认 `opt` 表示运营后端。读取中空白值会回退默认 `opt`，超过 32 字符返回校验错误。
- `realm`（列 `realm`，varchar(32)，可空，索引 `adm_user_realm_index`）：预留的用户生效范围域，由使用端自由设定，未设置时不输出；超过 32 字符返回校验错误。
- 仅 Admin 用户表 `adm_user` 拥有这两个字段，`ptl_user` 不增加；`SafeUser` 对 Admin 用户返回 `userType`/`realm`（`realm` 未设置时省略）。
- `POST /api/iam/users`、`AdminUserService.createUser`、`IdentityService.register` 的 Admin realm 调用与 `config/bootstrap/users.yaml` 均支持可选 `userType` / `realm`；`bootstrapAdmin()` 对已存在用户保持幂等、不覆盖现有分类。
- 数据库升级执行 `schemas/database/versions/2026-12-26_01-admin-user-type-realm/<dialect>/upgrade.sql`（`schemaVersion` 6），存量 Admin 用户 `user_type` 自动回填 `opt`。

## OTP 联系方式绑定与忘记密码

Admin 专属实现位于 `packages/admin/src/identity/`，只使用 `adm_user`/`adm_credential`/`adm_session`：

- `AdminContactBindingService`（`sendCode` + `bind`）与 `AdminPasswordResetService`（`requestReset` + `resetPassword`）薄封装 `@comlino/console` 的通用 `ContactBindingService`/`PasswordResetService`，并注入 `AdminContactBindingRepository`/`AdminPasswordResetRepository`。
- 新增端点（路径与 Portal 相同，但进程与身份域隔离）：

```http
POST /api/auth/contact/otp      { email | phone }          authenticated
POST /api/auth/contact/bind     { email | phone, code? }   authenticated
POST /api/auth/password/forgot  { email | phone }          public
POST /api/auth/password/reset   { email | phone, code, newPassword } public
```

- `security.otp.enabled` 控制 `contact/bind` 是否必须携带验证码；密码重置始终需要验证码（邮件链接默认 `token`、短信默认 `numeric-6`，可用 `security.otp.codeFormat` / `security.otp.codeFormats` 调整），成功后撤销全部 Admin 会话。
- Admin 仍不提供自助注册（`POST /api/auth/register` 保持拒绝）；`AdminUserService.createUser` 支持可选 `phone` 并按唯一约束拒绝重复邮箱/手机号。
- `AdminUserRepository` 封装 `adm_user` 的用户查询（`findByUsername`/`findById`），bootstrap 通过它做幂等用户查找。
- UI 不包含在框架内，由各业务系统按上述接口自行实现；
- 配置项 `security.otp`（`enabled` 默认 `false`、`ttlSeconds` 默认 900、`resendIntervalSeconds` 默认 60、`maxAttempts` 默认 5，`codeFormat` / `codeFormats` 控制验证码规格）决定绑定校验是否强制验证码；密码重置始终需要验证码。

`createAdminPreset()` 使用：

```ts
createAdminComponents({ applicationId })
```

包括：

- Admin 用户、凭证和会话
- Admin 角色和 RoleBinding
- 共享 Tenant、Membership 服务
- Admin 权限资源、导航、字典和设置
- 审计
- `workspace` / `project` / `tenantProfile` 需要显式能力启用

### 2.2 Admin 运营服务

`AdminOperationsService`：

- 查看租户列表/详情
- 停用租户
- 查看 Portal 用户
- 查看 Portal 操作审计

它不调用 Portal HTTP API，只使用共享领域服务或 Portal 表。

### 2.3 基础组件

- `apiComponent()`：API Registry
- `webComponent()`：Pactor 运行时
- `httpComponent()`：HTTP 监听、认证、授权、校验、Result

`httpComponent` 默认：

- `after: ['web', ...console services, 'operations']`
- `multipart: true`
- `authService: 'identity'`
- `authorizationService: 'iam'`；
- `auditService: 'audit'`，运营路由审计落 Admin 操作审计表。

### 2.4 实体

`preset.entities`：

```ts
[
  ...consoleEntities('admin', adminRealmEntities, capabilities),
  ...ADMIN_OPERATION_ENTITIES
]
```

其中 `ADMIN_OPERATION_ENTITIES` 包含：

- `PortalUserEntity`（`ptl_user`）
- `PortalOperationLogEntity`（`ptl_operation_log`）

这是为了运营接口读取 Portal 用户和审计，不代表共用身份。

---

## 3. 模块结构

```text
packages/admin/src/
  index.ts       Admin preset：Console Admin + operations + web/http
  operations.ts  AdminOperationsService、运营路由、super role 初始化
  identity/      Admin 专属 identity 实现：admin-user repository、contact binding、password reset、AdminUserService
  component.ts   Admin 领域与 endpoint 组件装配
```

### 3.1 `index.ts`

负责：

- 合并 Console Admin 组件；
- 合并 Admin 运营组件；
- 添加 API/Web/HTTP；
- 返回 `components` / `entities` / `source`。

### 3.2 `operations.ts`（历史兼容）

负责历史兼容的 `/api/operations/*` 路由和 `seedAdminSuperRole()`；新增运营能力使用 `admin.*` 资源与 Admin 领域路由。

---

## 4. 快速开始

### 4.1 `bootstrapApplication`

```ts
import { bootstrapApplication } from '@comlino/core'
import { createAdminPreset } from '@comlino/admin'

const preset = createAdminPreset({
  applicationId: 'example-saas',
  listen: true,
  docs: { enabled: true, title: 'Admin API' }
})

const app = await bootstrapApplication({
  root: process.cwd(),
  target: 'admin',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: {
      entities: preset.entities,
      createSchema: false
    },
    security: {
      keyProvider: {
        type: 'environment',
        reference: 'COMLINO_MASTER_KEY'
      },
      authKeyRef: 'ADMIN_AUTH_KEY'
    }
  }
})
```

### 4.2 手动装配

```ts
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createAdminPreset } from '@comlino/admin'

const appRoot = process.cwd()
const config = await loadApplicationConfig({ root: appRoot })
const preset = createAdminPreset({
  applicationId: config.application.id,
  listen: true
})

const app = new ComlinoApplication({
  applicationId: config.application.id,
  target: 'admin',
  config: new ConfigService(config, appRoot),
  sources: [preset.source],
  components: preset.components,
  core: {
    database: {
      entities: preset.entities,
      createSchema: false
    },
    security: {
      keyProvider: {
        type: 'environment',
        reference: 'COMLINO_MASTER_KEY'
      },
      authKeyRef: 'ADMIN_AUTH_KEY'
    }
  }
})

await app.start()
```

---

## 5. 首次运营账号

生产环境不要内置 `admin/admin`，也不要自动创建弱密码账号。

推荐流程：

```ts
import { seedAdminSuperRole } from '@comlino/admin'

// 通过受控 bootstrap 提供用户
const identity = app.ctx.get('identity')
const user = await identity.register({
  username: 'operator',
  password: 'strong-password'
})

await seedAdminSuperRole(app.ctx, { userId: user.id })
```

`seedAdminSuperRole()` 会：

1. 创建或复用 `super-admin` 角色；
2. 给该角色授予所有 `targets: ['admin']` 的资源；
3. 把用户以 `subjectType: 'user'`、`scope: 'system'` 绑定到角色。

它 **不会**自动运行；必须由受控 bootstrap/部署任务显式调用。

---

## 6. Admin 运营接口

| 方法 | 路径 | 资源 | Scope |
|---|---|---|---|
| GET | `/api/operations/tenants`（legacy） | `operations.tenant:list` | `system` |
| GET | `/api/operations/tenants/:id`（legacy） | `operations.tenant:read` | `system` |
| POST | `/api/operations/tenants/:id/disable`（legacy） | `operations.tenant:disable` | `system` |
| GET | `/api/operations/users`（legacy） | `operations.user:list` | `system` |
| GET | `/api/operations/audit`（legacy） | `operations.audit:list` | `system` |

这些路由：

- 只适用于 Admin realm；
- 需要 `system` scope；
- 需要对应的 `operations.*` 资源；
- 不会通过 Portal HTTP API；
- 不会把 Portal Token 当成 Admin Token。

### 6.1 数据来源

| 接口 | 数据来源 |
|---|---|
| 租户列表/详情 | `TenantService`（共享领域服务） |
| 停用租户 | `TenantService.disable()` |
| Portal 用户 | `ptl_user` |
| Portal 审计 | `ptl_operation_log` |

生产数据库账号需要具备对应的只读/受控权限；不要给 Admin 应用过大的 DB 权限。

---

## 7. 配置项

`createAdminPreset()`：

| 选项 | 默认 | 说明 |
|---|---|---|
| `applicationId` | 必填 | 必须和 `config.application.id` 一致 |
| `listen` | `true` | 是否启动 HTTP 监听 |
| `docs` | 未开启 | OpenAPI/docs 路由 |
| `multipart` | `true` | 是否启用文件上传解析 |
| `csrf` | 未配置 | Cookie 请求的 CSRF 校验器 |
| `bodyLimit` | HTTP 默认 | 请求体大小限制 |
| `tenantInitializer` | Console owner initializer | 共享租户初始化 |
| `capabilities` | Console 默认完整能力 | 裁剪 workspace/project/tenantProfile 等可选模块 |

Admin preset 默认保持 Console 的完整兼容能力集合；需要精简运营端时，可传
`capabilities: { workspace: false, project: false }`，对应组件、
实体、资源和 HTTP 启动依赖会一起裁剪。

---

## 8. 和扩展一起使用

Admin 也可以加载 target 为 `admin` 的扩展：

```ts
import { loadDeployment } from '@comlino/extensions'

const deployment = await loadDeployment({
  root: process.cwd(),
  target: 'admin',
  database: config.database?.driver ?? 'sqlite',
  allowUnsigned: true // 仅开发
})

const app = new ComlinoApplication({
  // ...
  sources: [preset.source, ...deployment.sources],
  components: [...preset.components, ...deployment.components],
  core: {
    database: {
      entities: preset.entities
    }
  }
})
```

扩展资源和路由通过 contribution 进入 Admin，不需要修改 `@comlino/admin`。

---

## 9. 如何扩展 Admin

### 9.1 增加运营接口

1. 在 `AdminOperationsService` 增加只读/受控方法；
2. 在 `registerOperationsEndpoints()` 注册路由；
3. 声明 `admin.*` 资源；
4. 使用 `scope: 'system'`；
5. 加审计/测试。

### 9.2 增加运营组件

```ts
{
  id: 'admin.my-operations',
  provides: ['myOperations'],
  inject: ['database', 'api'],
  apply(ctx) {
    // 初始化服务和路由
  }
}
```

不要直接注册 Fastify 路由；必须通过 `ctx.get('api').register()`。

### 9.3 增加 Admin 资源

在 Console 的 contribution 中声明：

```ts
registrar.resources([
  {
    code: 'admin.report:view',
    labelKey: 'admin.operations.report.view',
    scope: 'system',
    targets: ['admin']
  }
])
```

`seedAdminSuperRole()` 会把它授予 super-admin。

---

## 10. 安全设计

- Admin/Portal 使用不同 realm；
- 不同 Auth Key、Token issuer/audience；
- 不同数据库账号；
- Admin 不打开 Portal HTTP；
- 所有运营接口要求 `scope: 'system'`；
- 新增运营资源使用 `admin.*`；`operations.*` 只保留历史兼容。
- 不自动创建默认弱密码管理员；
- 生产禁用 `createSchema`；
- 数据库账号只授予必要的 Portal 表/列权限；
- 运营操作必须审计；
- 多进程不共享 Session、Token 或内存连接池。

---

## 11. 测试

```bash
pnpm vitest run tests/admin.test.ts
```

覆盖：

- Admin preset 启动；
- Console capability 裁剪；
- 运营账号注册；
- `seedAdminSuperRole()`；
- 未认证拒绝；
- 历史兼容：`/api/operations/tenants`、`/api/operations/users`。

---

## 12. 当前边界

1. Admin 不是 Portal 的管理员账号，也不是 Portal 的 UI。
2. Admin 和 Portal 应作为独立进程部署。
3. Admin 不使用 Portal HTTP API。
4. `seedAdminSuperRole()` 不会自动执行。
5. 运营接口读取 Portal 表，需要生产 DB 授权配合，应用层授权不能替代 DB 权限。
6. 生产不能开启 `createSchema`。
7. 未实现 Admin 专用的邀请/审批工作流；运营账号由受控 bootstrap 管理。

---

## 13. 常见问题

### “Admin 用户能直接登录 Portal 吗？”

不能。Admin 和 Portal 是两套身份表、Session 和 Auth Key。

### “Admin 能通过 Portal API 管理数据吗？”

不依赖。Admin 通过共享 Console 服务和共享表访问，不调用 Portal HTTP。

### “Admin 能看到 Portal 用户吗？”

可以，通过历史兼容的 `/api/operations/users`（需要 `operations.user:list` 和 system scope）；新接口使用 `admin.*`。

### “Admin 能删除 Portal 数据吗？”

当前运营接口只提供查询和停用租户，不提供删除业务数据。

### “为什么 Admin 需要 Portal 实体？”

为了运营视图读取 `ptl_user` 和 `ptl_operation_log`；这不代表两端共享身份域。


## Optional bootstrap files

`bootstrapAdmin(ctx, { root })` reads, when present:

```text
<root>/config/bootstrap/roles.yaml
<root>/config/bootstrap/users.yaml
```

Roles are system roles; `administrator: true` grants every resource targeting
`admin`. Users are created only when missing and bound at system scope. The
operation is idempotent and keeps an existing user's password and
`passwordChangeRequired` state.

Newly created bootstrap users default to `requirePasswordChange: true`: their
first login receives a restricted session that can only change the password
(and must sign in again with the new password afterwards). Set
`requirePasswordChange: false` only for controlled automation or tests.

```yaml
roles:
  - roleCode: sys_admin
    roleName: System Administrator
    administrator: true
users:
  - loginName: admin
    password: Admin12345
    roleCodes: [sys_admin]
    requirePasswordChange: true # default
```

`resources` uses Comlino flat resource codes (for example `iam.role:list`).
The reference project's `domain/module/grantGroups` shape must be mapped to the
actual resource codes registered by this application.
