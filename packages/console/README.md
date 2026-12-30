# @comlino/console

`@comlino/console` 是 Comlino 的**共享平台领域层**。

它把 Admin 和 Portal 都要用的能力集中在一处：

- 用户注册、登录、Session
- OTP 验证码、忘记密码与联系方式绑定（公共模板，发送/查询/校验分离）
- 角色、授权、数据范围
- 租户、成员、邀请
- 工作空间、项目
- 菜单、权限资源
- 字典、设置
- 审计日志

Admin 和 Portal 复用同一套领域逻辑，但使用不同的 realm、不同的用户体系、
不同的表和不同的授权数据。

---

## 1. 一句话理解

> **Console 负责共享后台的业务规则和权限，不负责 HTTP 框架，也不负责页面渲染。**

它提供服务和 Cordis 组件。HTTP 路由与请求 Schema 由 Admin 和 Portal 分别定义，页面由 `@comlino/web` 提供。

---

## 2. 先理解几个词

| 词 | 可以理解为 | 在本包里的含义 |
|---|---|---|
| **Realm** | 运行端 | `admin` 或 `portal`，两端的用户、角色和授权数据隔离 |
| **Tenant** | 客户/企业空间 | 数据隔离的最高业务边界 |
| **TenantProfile** | 租户资料 | 个人/团队/组织/企业通用的 1:1 资料，不是 Scope |
| **Membership** | 成员关系 | 某个用户属于某个租户 |
| **Role** | 职位 | 例如 owner、auditor、operator |
| **Grant** | 权限项 | 角色拥有某个资源，例如 `iam.role:list` |
| **Binding** | 任命书 | 把角色授予某个主体，并限定 scope 和有效期 |
| **Scope** | 数据边界 | 例如 tenant、workspace、project |
| **Resource** | 权限资源码 | 例如 `tenant.tenant:list`，用于 API/菜单/页面授权 |
| **Navigation** | 菜单 | 菜单可见性来自资源权限，但菜单隐藏不等于禁止访问 |
| **Dictionary** | 下拉选项 | 状态、类型等稳定编码和多语言标签 |
| **Settings** | 配置 | application / tenant / user 三层覆盖 |
| **Audit** | 审计日志 | 谁在什么时候做了什么，结果如何 |

### 2.1 为什么需要 Tenant？

一个 Portal 可能服务很多客户。每个客户是一个 tenant。

租户决定：

- 用户属于哪个客户；
- 角色授权在哪个租户生效；
- 工作空间、项目属于哪个租户；

### 2.2 Role、Grant、Binding 的区别

很多系统把这三个概念混在一起，这里分开：

```text
Role     = 职位，例如 auditor
Grant    = 这个职位可以做什么，例如 iam.role:list
Binding  = 把职位授予谁，在哪个范围，到什么时候
```

例子：

```text
角色：auditor
权限：iam.role:list、audit.operation:list
绑定：授予 membership m1，在 tenant t1，有效期到 2026-12-31
```

### 2.3 Scope 是什么？

Scope 不是权限本身，而是“在哪个数据范围内操作”。

常见 scope：

```text
tenant:t1
workspace:t1:w1
project:t1:w1:p1
```

IAM 会把 RoleBinding 的 scope 和请求 scope 做匹配并签发授权上下文；数据域行过滤由
`DataRepository` 按实体继承关系和已验证的 `VerifiedDataScope` 生成，IAM 不再生成
tenant/workspace/project 行谓词，只保留 grant 自带字段/行规则。浏览器数据域以服务端
会话为准：`ptl_session` / `adm_session` 保存 `tenant_id`/`workspace_id`/`project_id`/
`scope_version`，scope cookie 只是镜像。

---

## 3. 模块划分

```text
packages/console/src/
  identity/      用户注册、登录、Session、OTP、验证码发送/查询/校验
  iam/           角色、Grant、Binding、授权引擎
  navigation/    菜单同步、覆盖、权限过滤
  dictionary/    字典同步、租户覆盖
  settings/      设置定义、优先级、校验
  tenant/        租户、成员、邀请、owner 初始化
  workspace/     工作空间
  project/       项目
  audit/         操作/登录审计
  component.ts   Cordis 领域组件组合
  preset.ts      Admin/Portal 可复用的 preset
  contracts.ts   资源、导航、设置、字典、状态码、消息
```

| 模块 | 服务 / `ctx` key | 主要能力 |
|---|---|---|
| `identity` | `IdentityService` / `ctx.identity`；`OtpService` / `ctx.identityOtp` | `IdentityService`：注册（委托 `IdentityRegistrationService`）、登录、登出、Session/数据域持久化、密码、AuthProvider、共享 `ScopeAccessHandler`；独立 `OtpService`：发码（`sendOtp`）、查询、校验/消费/作废并发布 `identity.otp.send` 事件；通用模板 `PasswordResetService`（`requestReset`/`resetPassword`）与 `ContactBindingService`（`sendCode`/`bind`），通过 `PasswordResetTarget`/`ContactBindingTarget` 端口由 realm 实现 |
| `iam` | `IamService` / `ctx.iam` | 角色、Grant、Binding、`AuthorizationPort` |
| `navigation` | `NavigationService` / `ctx.navigation` | 菜单同步、覆盖、按资源过滤 |
| `dictionary` | `DictionaryService` / `ctx.dictionaries` | 字典定义、租户覆盖、多语言 |
| `settings` | `SettingsService` / `ctx.settings` | 定义、优先级、security floor |
| `tenant` | `TenantService` / `ctx.tenants` | 租户、成员、邀请、转移、停用、personal/single provision |
| `tenant profile` | `TenantProfileService` / `ctx.tenantProfiles` | 通用租户资料（个人/团队/组织/企业）；`ensure` 不覆盖已有值 |
| `workspace` | `WorkspaceService` / `ctx.workspaces` | 可选工作空间 |
| `project` | `ProjectService` / `ctx.projects` | 可选项目 |
| `audit` | `AuditService` / `ctx.audit` | 操作/登录审计、CSV、AuditPort |

---

## 4. 设计

### 4.1 分层

```text
HTTP 请求
  ↓
  ↓
Service            领域规则、事务、权限检查
  ↓
Repository/ORM     实体、租户过滤、事务
  ↓
数据库 / 对象存储
```

原则：

- Service 不直接操作 Fastify；
- Endpoint 不承载业务规则；
- 实体不直接暴露给 HTTP；
- 所有路由通过 `ApiRegistry` 声明 access；
- 实体继承决定数据域（tenant/workspace/project/global）；请求级 workspace/project 仓库通过
  `DataRepository` + `VerifiedDataScope` 强制过滤，身份/IAM/设置/审计等全局表使用显式
  边界条件，不自动追加租户条件；跨租户系统访问必须显式 `runAsSystem(reason)` 并审计。
- 敏感字段返回 DTO，不直接序列化实体。

### 4.2 Admin 和 Portal 如何隔离

两端使用不同 realm：

- 用户、密码、Session 使用不同表；Session 保存 `tenant_id`/`workspace_id`/`project_id`/`scope_version`，存量数据库需执行三方言 `schemas/database/versions/2026-12-15_01-session-scope/<dialect>/upgrade.sql`；
- 角色和 RoleBinding 使用不同表；
- 权限 Grant 和设置等共享表带有 `applicationId` / `realm` 条件；
- Tenant 数据按 tenant scope 隔离；
- Admin 的跨租户运营接口使用独立的 operations 资源，不混入普通租户权限。

`consoleEntities(realm, realmEntities, capabilities)` 会选择对应 realm 和能力的实体集合；不传能力时保持完整兼容集合。

### 4.3 组件装配

`createConsoleComponents()` 返回一组 Cordis 组件：

```text
audit → tenants → iam → identity → navigation
     → dictionaries → settings
     → [tenantProfile] → [workspaces] → [projects]
```

主要依赖：

- 所有领域都需要 `database`；
- identity 需要 `security`、`audit`；
- iam 需要 `tenants`（成员查询）；
- navigation 需要 `iam`（资源过滤）；
- 所有组件通过 `api` 注册路由。

---

### 4.4 能力组合

`createConsoleComponents()` 和 `consoleEntities()` 支持能力配置：

```ts
const capabilities = {
  tenantMode: 'single', // multi | single | personal
  tenantProfile: true,
  workspace: true,
  project: false
}
```

- `tenantMode: personal`：注册时自动创建个人 tenant；
- `tenantMode: single`：首次注册创建固定 tenant，后续用户自动加入 membership；
- `tenantMode: multi`：保留用户创建/加入租户的 SaaS 流程；
- `tenantProfile`：注册 TenantProfile 实体/路由；
- `workspace` / `project`：决定是否创建对应组件、实体和贡献；

Admin 和 Portal 分别通过 `adminContributionSource()` 和 `portalContributionSource()` 提供自己的资源清单，并按 capability 过滤可选模块。
`createPortalPreset({ profile })` 会使用对应的能力组合。

## 5. 快速开始

### 5.1 推荐：使用 Admin/Portal preset

真正运行 Admin 或 Portal 时，推荐直接使用：

```ts
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({
  applicationId: 'my-app',
  listen: true
})
```

`@comlino/portal` / `@comlino/admin` 会组合：

- Console 领域组件；
- `apiComponent()`；
- `webComponent()`；
- `httpComponent()`；
- 对应的 entities 和 contribution source。

### 5.2 自定义 Portal 应用装配

```ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent } from '@comlino/service'
import { createPortalComponents, portalContributionSource, portalRealmEntities } from '@comlino/portal'
import { consoleEntities } from '@comlino/console'

const app = new ComlinoApplication({
  applicationId: 'my-app',
  realm: 'portal',
  target: 'portal',
  config,
  sources: [portalContributionSource()],
  components: [
    ...createPortalComponents({ applicationId: 'my-app' }),
    apiComponent(),
    httpComponent({
      listen: true,
      after: [
        'portalEndpoints', 'identity', 'iam', 'tenants', 'navigation',
        'dictionaries', 'settings', 'workspaces',
        'projects', 'audit'
      ]
    })
  ],
  core: {
    database: {
      entities: consoleEntities('portal', portalRealmEntities)
    },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})
```

注意：

- `createConsoleComponents` 只提供领域组件；
- 还需要 `apiComponent` 和 `httpComponent`；
- `httpComponent.after` 要等待 `portalEndpoints`，使用 Web 时也要等待 `web`；
- entities 必须注册到 ORM，否则服务启动后找不到表。

### 5.3 直接调用服务

```ts
const identity = ctx.get('identity')
const user = await identity.register({
  username: 'alice',
  password: 'correct horse battery',
  displayName: 'Alice'
})

const login = await identity.login({
  username: 'alice',
  password: 'correct horse battery'
})

const iam = ctx.get('iam')
const role = await iam.createRole({
  tenantId: 't1',
  code: 'auditor',
  name: 'Auditor'
})

await iam.setGrants(role.id, [
  { resourceKey: 'iam.role:list' },
  { resourceKey: 'audit.operation:list' }
])

await iam.createBinding({
  roleId: role.id,
  subjectType: 'membership',
  subjectId: 'm1',
  scope: { type: 'tenant', tenantId: 't1' }
})
```

---

## 6. 核心流程

### 6.1 注册和登录

注册：

1. 校验用户名和密码；
2. 用户名/邮箱规范化；
3. Argon2id 哈希密码；
4. 创建 User 和 Credential；
5. 写审计。

登录：

1. 查用户和密码凭据；
2. 校验状态和密码；
3. 生成 Session token 和 CSRF token；
4. 数据库只保存 token digest；
5. 写入 session 数据域字段：仅有一个 ACTIVE 租户成员关系时默认选中 `tenantId`，否则 `scope_version = 0` 且数据域为 `none`；
6. 返回明文 token、`dataScope` 一次并下发镜像作用域 cookie；
7. 写登录审计。

`POST /api/auth/scope` 先通过共享 `ScopeAccessHandler` 校验归属，再持久化 session 数据域并递增 `scopeVersion`，同时返回新的镜像 cookie；失败时 session/cookie 均不变。旧 session（`scope_version < 0`）首次归属校验通过后写回 session。密码修改会撤销该用户所有 Session，要求重新登录。

强制改密与凭证过期：

- 用户上的 `passwordChangeRequired` 表示当前密码是 bootstrap 默认密码或管理员重置的临时密码；`adm_credential` / `ptl_credential` 的 `expiresAt` 为空表示永不过期，设置后按日期判断过期。
- 登录响应返回 `passwordChangeRequired` 与 `passwordExpired`（`GET /api/auth/me` 同样返回）；两者任一为真时，认证结果携带 `PASSWORD_CHANGE_REQUIRED` 会话限制。
- 受限会话仅允许访问显式声明 `allowSessionRestrictions` 的路由：`/api/auth/me`、`/api/auth/password`、`/api/auth/logout`、`/api/auth/login`、公开启动配置及经裁剪的 `/api/sitemap`、`/api/pages/:id`、`/api/fragments/:id`；其他 API 在 scope/资源授权与 schema 校验前返回 `403 AUTH.PASSWORD_CHANGE_REQUIRED`，页面端只保留公开页面与改密页。
- `POST /api/auth/password` 拒绝新旧密码相同（`422 CONSOLE.PASSWORD_UNCHANGED`），成功后清除 `passwordChangeRequired` 与 `expiresAt`、吊销全部 Session 并清除 cookie，用户必须使用新密码重新登录。
- Admin 管理员重置密码接口 `POST /api/iam/users/:id/reset-password`（资源 `admin.iam.user:reset-password`）生成一次性临时密码，有效期 7 天（`credential.expiresAt = now + 7d`），设置 `passwordChangeRequired = true` 并吊销目标用户会话。

### OTP 验证码与忘记密码基础能力

- 独立服务 `OtpService`（`ctx.identityOtp`，不并入 `IdentityService`）：`sendOtp`（写 `cm_otp` 摘要并发布 `identity.otp.send` 事件）、`queryOtp`、`verifyOtp`（失败累加尝试次数）、`consumeOtp`、`verifyAndConsumeOtp`、`revokeActive`。支持 `numeric-4` / `numeric-6` / `numeric-8` / `alphanumeric-6` / `alphanumeric-8`（去除易混淆 0/O/1/I 的大写字母数字）/ `token`（高熵长令牌）规格；默认普通验证码为 `numeric-6`，邮件密码重置链接为 `token`，可通过 `security.otp.codeFormat` 与按用途覆盖的 `security.otp.codeFormats` 调整；库里只存 HMAC 摘要。
- 事件契约在 `@comlino/base`：`IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'` 与 `IdentityOtpSendPayload`（`otpId/applicationId/realm/purpose/channel/target/code/expiresAt`）。扩展通过 `ctx.get('domainEvents').subscribe(IDENTITY_OTP_SEND_EVENT, handler)` 订阅并发送邮件/短信；监听器不得记录 `code`。
- `IdentityRegistrationService`（基础注册、邮箱/手机号/用户名统一账号标识与唯一冲突检查）与 `safe-user.mapper`（`SafeUser.phone`、`contactBindingRequired`；Admin realm 额外返回 `userType`/`realm`）；`IdentityService.register` 委托给它并保留 `onUserReady`。Admin realm 的 `register` 选项支持可选 `userType`（空白/缺省回退 `opt`，最长 32 字符）与 `realm`（可空，最长 32 字符），Portal 实体不写这两个字段。
- 模板服务与端口：`PasswordResetService`（`PasswordResetTarget`，`requestReset`/`resetPassword`）、`ContactBindingService`（`ContactBindingTarget`，`sendCode`/`bind`）。Portal/Admin 各自实现 Target 端口与专属服务。
- `security.otp.enabled=true` 时，邮箱/手机号注册必须消费 `purpose=register` 验证码；仅用户名注册后由 UI 通过 contact 接口完成邮箱/手机号绑定（`contactBindingRequired` 为提示字段，不强制拦截）。
- 状态码：`CONSOLE.OTP_REQUIRED`（400）、`CONSOLE.OTP_INVALID`（400）。审计新增 `PASSWORD_RESET_REQUESTED`/`PASSWORD_RESET_COMPLETED`/`REGISTER_OTP_SENT`/`CONTACT_OTP_SENT`/`EMAIL_BOUND`/`PHONE_BOUND`，不含验证码。

### 6.2 创建租户和 owner

`TenantService.create()` 在一个事务里：

```text
创建 Tenant
创建 owner Membership
调用 TenantInitializer.required()
  ├─ 创建 per-tenant owner Role
  ├─ 给 owner 授予 portal 资源
  └─ 绑定 owner Membership
提交事务
```

默认的 `createOwnerInitializer(snapshot, appId, entities, db)` 会给 owner 授予所有
portal 资源，但排除 `operations.*` 运营资源。

任何一步失败，事务回滚，不会留下半初始化租户。

转移 owner 时，`TenantService.transferOwner()` 除更新 `ownerMembershipId` 外，还会
通过 `TenantInitializer.transferOwner(context, input)` 在同一事务内撤销旧 owner membership 的
owner RoleBinding，并激活新 owner membership 的绑定。自定义 initializer 如果不实现
该方法，需要自行保证 IAM 绑定一致。

### 6.3 授权请求

`IamService.authorize()` 的顺序：

1. 校验请求 scope；
2. 校验贡献清单中声明的资源；
3. 找 principal 的有效 membership（tenant 场景）；
4. 找有效 RoleBinding（subject/scope/有效期/状态）；
5. 找 role 的 ALLOW Grant；显式 DENY 优先；
6. 合并 Grant 的字段限制；
7. 生成带授权 scope 和 fields 的 `AuthorizationContext`（不再生成数据域 tenant/workspace/project 行谓词）。

默认拒绝：没有资源、没有 Grant、Binding 过期、membership 无效、scope 不匹配都会失败。

### 6.4 菜单

`NavigationService.sync()` 把 contribution 中的默认菜单写入数据库。

用户看到的菜单：

```text
enabled = true
且 (没有 resourceKey 或当前用户拥有该资源)
```

同步会解析声明中的 `parentCode`，更新系统菜单的 path/resource/sort，并停用已从
contribution 移除的系统菜单；用户通过 `update()` 产生的 label/order/enabled/parent
覆盖会保留（该行 `system` 变为 false）。菜单隐藏不等于 API 禁止访问；API 仍会独立授权。

### 6.5 设置

`SettingsService.list()` 的优先级：

```text
user > tenant > application > definition default
```

`securityFloor: true` 的设置不能被 tenant/user 覆盖。
设置行按 `applicationId + realm + scopeKey + key` 唯一，Admin 与 Portal 的同名设置
互不覆盖。

Secret 设置不会以明文写入普通 Settings，需要走 Secret 服务。

### 6.6 审计

审计分两类：

- 操作审计：谁做了什么业务动作；
- 登录审计：成功/失败登录；

`eventId` 用于幂等：重复写入同一个 eventId 不会产生重复记录。

`AuditService.asAuditPort()` 可以接入 `httpComponent.audit`，记录 HTTP 路由的
`audit` 声明结果。

## 7. 内置 HTTP API

Admin 和 Portal 在各自的 `<feature>/endpoint/` 中通过 `ApiRegistry` 注册接口。下表汇总两端涉及的接口。

| 前缀 | 能力 |
|---|---|
| `/api/auth/*` | 注册（含注册验证码）、登录、登出、me、Session、密码、联系方式绑定、忘记密码/重置 |
| `/api/iam/*` | 角色、Grant、Binding、资源目录 |
| `/api/tenants/*` | 租户、成员、邀请、转移、停用 |
| `/api/invitations/accept` | 接受邀请 |
| `/api/workspaces/*` | 工作空间 |
| `/api/workspaces/:id/projects` | 项目 |
| `/api/system/navigation` | 菜单 |
| `/api/system/dictionaries` | 字典 |
| `/api/system/settings` | 系统设置 |
| `/api/profile/preferences` | 用户偏好 |
| `/api/audit/*` | 操作/登录审计、CSV |

### 7.1 主要接口

| 方法和路径 | 说明 |
|---|---|
| `POST /api/auth/register/otp` | 发送注册验证码（Portal，`email`/`phone` 二选一） |
| `POST /api/auth/register` | 注册；支持 `username`/`email`/`phone` 账号标识与 `code` 验证码（Portal） |
| `POST /api/auth/contact/otp` | 已登录用户发送邮箱/手机号绑定验证码 |
| `POST /api/auth/contact/bind` | 校验并绑定邮箱/手机号（`security.otp.enabled=true` 时 `code` 必填） |
| `POST /api/auth/password/forgot` | 申请重置验证码（`email`/`phone` 二选一，防枚举统一成功） |
| `POST /api/auth/password/reset` | 用邮箱/手机号 + 验证码重置密码，撤销全部会话 |
| `POST /api/auth/login` | 登录 |
| `POST /api/auth/logout` | 登出 |
| `GET /api/auth/me` | 当前用户 |
| `GET /api/auth/sessions` | Session 列表 |
| `DELETE /api/auth/sessions/:id` | 撤销 Session |
| `POST /api/auth/password` | 修改密码；清除强制改密标记与过期时间并吊销全部 Session，要求重新登录 |
| `GET /api/iam/users` | 租户成员用户列表 |
| `GET /api/iam/users/:id` | 用户详情 |
| `POST /api/iam/users/:id/disable` | 停用用户（Admin 资源） |
| `GET/POST /api/iam/roles` | 角色列表/创建 |
| `PATCH/DELETE /api/iam/roles/:id` | 更新/删除角色 |
| `GET/PUT /api/iam/roles/:id/grants` | 查看/设置 Grant |
| `GET/POST /api/iam/bindings` | Binding 列表/创建 |
| `DELETE /api/iam/bindings/:id` | 撤销 Binding |
| `GET /api/iam/resources/options` | 角色授权的资源选项 |
| `GET/POST /api/tenants` | 租户列表/创建 |
| `GET /api/tenants/:id` | 租户详情 |
| `POST /api/tenants/:id/disable` | 停用租户 |
| `POST /api/tenants/:id/owner` | 转移 owner |
| `GET/PUT /api/tenants/:id/profile` | 读取/更新 TenantProfile |
| `GET /api/tenants/:id/members` | 成员列表 |
| `POST /api/tenants/:id/invitations` | 邀请成员 |
| `POST /api/invitations/accept` | 接受邀请 |
| `DELETE /api/tenants/:id/members/:userId` | 移除成员 |

`GET /api/tenants` 是登录后的自范围发现接口（`authenticated`），用户只能拿到自己的
membership；租户详情及后续操作仍需要 tenant scope/resource 授权。
| `GET/POST /api/workspaces` | 工作空间列表/创建 |
| `GET/POST /api/workspaces/:id/projects` | 项目列表/创建 |
| `GET /api/audit/operations` | 操作审计 |
| `GET /api/audit/logins` | 登录审计 |
| `GET /api/audit/operations/export` | CSV 导出 |

---

## 8. 如何扩展

### 8.1 增加资源、菜单、页面

在扩展的 contribution 中声明：

```ts
registrar.resources([
  {
    code: 'example.report:list',
    labelKey: 'example.report.list',
    scope: 'tenant',
    targets: ['portal']
  }
])

registrar.navigation([
  {
    code: 'example.report',
    labelKey: 'example.report.nav',
    path: '/reports',
    resource: 'example.report:list'
  }
])

registrar.pages([
  {
    id: 'example.report.list',
    moduleId: 'example.report-ui',
    resource: 'example.report:list',
    targets: ['portal']
  }
])
```

资源同步后，IAM 才能授予/检查它；导航同步后，菜单才会出现。

### 8.2 增加设置和字典

```ts
registrar.settings([
  {
    namespace: 'example',
    key: 'report.pageSize',
    type: 'number',
    defaultValue: 20,
    scopes: ['application', 'tenant', 'user'],
    labelKey: 'example.report.pageSize',
    validator: { type: 'integer', minimum: 1, maximum: 100 }
  }
])
```

### 8.3 自定义租户初始化

```ts
createConsoleComponents({
  applicationId: 'my-app',
  realm: 'portal',
  tenantInitializer: {
    async required(context, input) {
      // context.db.boundaryRepository(...) 获取仓库；不能使用 EntityManager 或远程系统
    },
    async optional(input) {
      // 事务提交后执行；必须幂等
    }
  }
})
```

### 8.4 增加领域服务

1. 新建 `src/<domain>/domain/entity/`、`repository/` 和 `service/`；
2. 在 `consoleEntities(realm)` 中注册实体；
3. 在 `createConsoleComponents()` 中新增 Cordis 组件；
4. 在对应 realm 包的 endpoint 文件中通过 `ApiRegistry` 注册路由；
5. 在 `contracts.ts` 中增加资源/菜单/状态码；
6. 加入测试和 README。

---

## 9. 安全设计

- 密码只存 Argon2id 哈希；
- Session 只存 digest，明文只返回一次；浏览器数据域以 session 为准（scope cookie 仅镜像），URL 查询参数不参与作用域解析；
- IAM 默认拒绝，显式 DENY 优先；数据域行过滤由 `DataRepository` 按实体继承与 `VerifiedDataScope` 强制，不再由 IAM 生成租户谓词；
- 所有 scoped 路由声明 `dataScope`，归属校验失败返回 404/403 且无副作用；
- RoleBinding 有 scope、有效期和状态；URL 中的 target tenant 必须与当前 scope 一致；
- IAM 角色/Grant/Binding 的读写都按 Portal tenant 过滤；
- 设置按 application/realm/scope 唯一，security floor 不能被低优先级覆盖；
- 密码 Credential 的唯一键包含 applicationId；
- OTP 验证码（`cm_otp`）只存 HMAC 摘要，明文只出现在 `identity.otp.send` 事件载荷中；支持冷却、过期、失败次数锁定、单次消费与 `realm + purpose + channel + target` 隔离；日志/审计/错误不含验证码；
- 密码重置始终需要验证码，`forgot` 对未知标识/停用/冷却统一响应；重置成功撤销该用户全部会话；
- 审计事件 idempotent，详情脱敏；
- 菜单、页面、API 分别授权，不能只靠菜单隐藏；
- Admin/Portal 使用不同 realm 和实体集合。

---

## 10. 测试

```bash
pnpm vitest run packages/console/test
```

覆盖：

- 注册、登录、Session；
- 租户创建、owner 授权；
- 跨租户隔离；
- IAM 角色/Grant/Binding；
- 导航过滤、声明父子解析、移除菜单停用；
- 设置优先级/security floor/realm 隔离/非法 scope；
- 字典同步/租户覆盖去重；
- owner 转移后的 IAM 绑定；
- 空间/项目唯一性；
- 审计幂等；

---

## 11. 当前边界

1. `createConsoleComponents()` 只包含领域组件，不包含 HTTP/Web 全量装配；完整应用使用 Admin/Portal preset。
2. Admin 和 Portal 共享领域代码，但不共享用户、Token 或授权数据。
3. `TenantInitializer.required`/`transferOwner` 在租户事务内执行，不能访问远程服务；远程副作用应放到 `optional` 并保证幂等。
4. 默认 owner initializer 会给 owner 授予所有 portal 资源，但排除 `operations.*` 兼容运营资源。
5. `NavigationService.update()` 修改的是菜单显示属性，不会授予资源权限。
6. `SettingsService` 不负责 Secret 明文存储；secret 设置应走 Secret 服务。
7. `AuditService` 的 HTTP AuditPort 需要显式装配到 `httpComponent.audit`；不传时 HTTP 路由审计使用 Noop。
9. 资源/导航/字典同步是幂等的；移除的系统资源/菜单/字典项会标记 inactive，不物理删除历史数据。
10. Admin 跨租户运营接口是 Admin 专属，不应授权给普通 Portal 角色。

---

## 12. 常见误解

### “Console 是 Admin 的 UI 吗？”

不是。Console 是领域服务层；UI 在 `@comlino/ui-admin` / `@comlino/ui-portal`，
公共页在 `@comlino/ui-shared`，HTTP 在 `@comlino/service`。

### “菜单配置了，用户就能访问页面吗？”

不一定。菜单只是显示；页面和 API 还会独立检查资源权限。

### “Role 就是权限吗？”

不是。Role 是职位；Grant 才是权限项；Binding 才把角色授予某人/某个范围。

### “Tenant 只是一个字段吗？”

不是。Tenant 是数据边界，影响成员、授权 scope、空间、项目、审计。

### “登录成功就有所有权限吗？”

不是。登录只证明身份；资源授权由 IAM 决定，默认拒绝。

### “修改密码只影响当前 Session 吗？”

不是。当前实现会撤销该用户所有 Session，要求重新登录。

---

## 13. API 速查

### 13.1 公共子路径

| 子路径 | 能力 |
|---|---|
| `@comlino/console` | 全部公共导出 |
| `@comlino/console/identity` | 身份、Session |
| `@comlino/console/iam` | 角色、授权 |
| `@comlino/console/navigation` | 菜单 |
| `@comlino/console/dictionary` | 字典 |
| `@comlino/console/settings` | 设置 |
| `@comlino/console/tenant` | 租户、成员、邀请 |
| `@comlino/console/membership` | 租户成员实体（兼容入口） |
| `@comlino/console/workspace` | 工作空间 |
| `@comlino/console/project` | 项目 |
| `@comlino/console/audit` | 审计 |

### 13.2 关键导出

| 导出 | 用途 |
|---|---|
| `createConsoleComponents()` | 组装 Console 领域组件 |
| `resolveConsoleCapabilities()` | 解析能力配置 |
| `TenantProfileService` | 通用 TenantProfile 读写 |
| `createAdminPreset()` / `createPortalPreset()` | 对应 realm 的服务、路由、实体与贡献（由各 realm 包导出） |
| `consoleContributionSource()` | 资源、菜单、页面、设置、字典等贡献 |
| `consoleEntities()` | 指定 realm 的 ORM 实体 |
| `createOwnerInitializer()` | 创建租户 owner 角色/授权/绑定 |
| `ConsoleCodes` | Console 状态码（含 `OTP_REQUIRED`、`OTP_INVALID`、`PASSWORD_UNCHANGED`） |
| `OtpService` / `OtpRepository` | 独立 OTP 发送/查询/校验/消费/作废服务与 `cm_otp` 仓储 |
| `IdentityRegistrationService` / `toSafeUser` | 基础注册（统一账号标识）与 `SafeUser` 映射（`phone`、`contactBindingRequired`） |
| `PasswordResetService` / `ContactBindingService` | 通用忘记密码/联系方式绑定模板（需注入 realm 的 Target 端口） |
| `CONSOLE_NAVIGATION` | 默认导航，资源清单由各 realm 提供 |
| `CONSOLE_SETTINGS` / `CONSOLE_DICTIONARIES` | 默认设置/字典 |
