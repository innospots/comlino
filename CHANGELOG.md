# Changelog

本文件记录 Comlino 的重要变更。格式参考 Keep a Changelog，版本号遵循 SemVer。

## [0.5.2] - 2026-12-30

### 修复

- **OTP 验证码规格与场景适配**
  - 修复 `OtpService` 邮件验证码固定生成高熵长 token、注册等验证码过长且难以输入的问题：普通 OTP 默认改为 `numeric-6`（6 位数字），支持 4/6/8 位数字、6/8 位大写字母数字（去除易混淆的 `0/O/1/I`）与 `token` 长 token 规格。
  - 按用途区分验证码规格：通过邮件链接发送的密码重置验证码（`password_reset` + 邮件）默认继续使用长 `token`，不受普通验证码默认规格影响；短信密码重置保持 6 位数字。
  - 新增配置项 `security.otp.codeFormat`（默认普通验证码规格）与 `security.otp.codeFormats`（按 `register` / `password_reset` / `bind_email` / `bind_phone` 覆盖），并同步更新应用配置 Schema、类型定义与各包文档。

### 变更

- 根工程、全部 `@comlino/*` 发布包与 CLI 版本同步升级为 `0.5.2`。

### 升级说明

- 默认普通邮件验证码（注册、联系方式绑定等）由高熵长 token 变为 6 位数字；如现有集成依赖长 token，可通过 `security.otp.codeFormat` 或按用途的 `security.otp.codeFormats` 显式配置为 `token` 或其他规格。
- 邮件密码重置链接默认仍使用 `token` 长令牌，无需额外配置；若显式设置 `codeFormats.password_reset`，则按该用途配置生效。

## [0.5.1] - 2026-12-26

### 新增

- **Admin 用户分类与预留 Realm**
  - `adm_user` 新增 `user_type`（默认 `opt`，表示运营后端，取值由使用端自由设定）与预留的 `realm`（可空，用户生效范围域），并为两列建立索引 `adm_user_user_type_index`、`adm_user_realm_index`；`ptl_user` 不增加这两个字段。
  - `IdentityRegistrationService`、`IdentityService` 与 `SafeUser` 映射支持 Admin 用户的 `userType`/`realm`（空白 `userType` 回退 `opt`，超长返回校验错误）；`AdminUserService`、`POST /api/iam/users` 与 bootstrap `users.yaml` 支持传入可选 `userType`/`realm`，新增 `AdminUserRepository` 负责 `adm_user` 查询并用于 bootstrap 幂等查找。
  - `@comlino/ui-admin` 用户管理页支持填写/展示用户类型与 Realm。
- **数据库**
  - 新增日期版本 `2026-12-26_01-admin-user-type-realm`（`schemaVersion` 6，三方言）。

### 变更

- 根工程、全部 `@comlino/*` 发布包与 CLI 版本同步升级为 `0.5.1`。

### 升级说明

- 已有数据库需执行对应方言的 `schemas/database/versions/2026-12-26_01-admin-user-type-realm/<dialect>/upgrade.sql`；存量 `adm_user` 的 `user_type` 默认回填 `opt`、`realm` 为空；全新安装的 `schemas/database/latest/` 与 CLI 模板已包含新结构与索引。

## [0.5.0] - 2026-12-25

### 新增

- **通用 OTP 验证码能力与事件解耦**
  - 新增共享表 `cm_otp`（`OtpEntity` / `OtpRepository`）与独立新服务 `OtpService`（`ctx.identityOtp`，不并入 `IdentityService`）：`sendOtp`/`queryOtp`/`verifyOtp`/`consumeOtp`/`verifyAndConsumeOtp`/`revokeActive`；email 渠道高熵令牌、sms 渠道 6 位数字码，只存 HMAC 摘要并支持冷却、过期、尝试次数锁定。
  - `@comlino/base` 新增 `IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'` 与 `IdentityOtpSendPayload` 事件契约；通过 `domainEvents` 发布，真实邮件/短信由外部扩展监听实现。
  - 新增配置项 `security.otp`（`enabled` 默认 false，`ttlSeconds`、`resendIntervalSeconds`、`maxAttempts`）。
- **注册验证与联系方式绑定**
  - `adm_user` / `ptl_user` 新增 `phone_normalized` 及邮箱/手机号唯一约束；新增 `IdentityRegistrationService`（邮箱/手机号/用户名统一账号标识），`IdentityService.register` 委托并保持兼容。
  - 新增 `PasswordResetService`（`PasswordResetTarget`）与 `ContactBindingService`（`ContactBindingTarget`）公共模板；`security.otp.enabled=true` 时邮箱/手机号注册与联系方式绑定需验证码。
  - Portal 专属：`PortalRegistrationService`、`PortalContactBindingService`、`PortalPasswordResetService`；Admin 专属：`AdminContactBindingService`、`AdminPasswordResetService`。
  - 新端点：Portal `POST /api/auth/register/otp`、扩展 `POST /api/auth/register`；Portal 与 Admin 均提供 `POST /api/auth/contact/otp`、`POST /api/auth/contact/bind`、`POST /api/auth/password/forgot`、`POST /api/auth/password/reset`。
  - 新增状态码 `CONSOLE.OTP_REQUIRED`、`CONSOLE.OTP_INVALID` 与审计事件；`SafeUser` 新增 `phone`、`contactBindingRequired`。
  - 无新增页面/UI（按业务系统单独实现）；`packages/ui-admin/ADMIN_ENDPOINT_COVERAGE.md` 登记新端点。
- **数据库**
  - 新增日期版本 `2026-12-25_01-identity-otp`（`schemaVersion` 5，三方言）：新增 `cm_otp`、`adm_user`/`ptl_user` 的 `phone_normalized` 与邮箱/手机号唯一索引。

### 示例

- `examples/admin-portal` 增加忘记密码与注册演示：
  - Portal 登录页新增「注册账号」与「忘记密码？」入口：`/register` 使用邮箱 + 邮箱验证码 + 密码完成注册；`/forgot-password` 申请后从服务端日志打开 `/reset-password` 重置门户密码，成功后跳转 Portal 登录页 `/login`。
  - Admin 提供独立的登录页与 `/forgot-password`、`/admin/reset-password` 重置管理员密码，成功后跳转 Admin 登录页 `/login`；Admin 不提供自助注册，账号仍由「用户管理」创建。
  - 两个 app 新增演示用 `otp-log-listener`（监听 `identity.otp.send` 并输出 `[otp-demo]` 日志，含验证码与重置链接），并在示例配置中启用 `security.otp.enabled: true`。

### 变更

- 根工程、全部 `@comlino/*` 发布包与 CLI 版本同步升级为 `0.5.0`；示例扩展兼容范围与 `frameworkVersion` 同步更新为 `^0.5.0` / `0.5.0`。

### 升级说明

- 已有数据库需执行对应方言的 `schemas/database/versions/2026-12-25_01-identity-otp/<dialect>/upgrade.sql`；全新安装的 `schemas/database/latest/` 与 CLI 模板已包含新结构。
- 新版本增加邮箱/手机号唯一约束，升级前需清理重复的 `email_normalized` / `phone_normalized`（清理 SQL 见 `schemas/database/README.md`），否则升级会失败。
- 部署方需安装监听 `identity.otp.send` 事件的扩展来完成真实邮件/短信下发。
- 扩展的作者兼容范围需覆盖 `0.5.0`（如 `comlino: ^0.5.0`）；示例扩展已同步更新并重新生成 lock。
- `examples/admin-portal` 内置的 `otp-log-listener` 会把验证码与重置链接输出到服务端日志，仅用于开发演示，生产环境应替换为真实邮件/短信监听器。

## [0.3.3] - 2026-12-21

### 新增

- **Admin 强制改密与受限会话**
  - `adm_user` / `ptl_user` 新增 `passwordChangeRequired`；bootstrap 默认密码用户与管理员重置密码后的用户首次登录必须改密，改密成功后清除标记并吊销全部 Session、清除 cookie，必须使用新密码重新登录。
  - `credential.expiresAt` 按日期生效：为空永不过期，到期后登录只获得仅可访问改密流程的受限会话；业务 API/页面返回 `AUTH.PASSWORD_CHANGE_REQUIRED`。
  - 新增服务端会话限制闸门：路由需通过 `allowSessionRestrictions` 显式放行；Web/Pactor 对受限会话只返回公开页面与改密页。
  - `POST /api/auth/password` 拒绝与当前密码相同的新密码（`CONSOLE.PASSWORD_UNCHANGED`），成功后清除 `credential.expiresAt`、吊销全部 Session 并清除 cookie。
- **Admin 用户管理与重置密码**
  - 新增 `POST /api/iam/users`（`admin.iam.user:create`）：创建 Admin 用户，支持初始密码与 `roleIds` 角色绑定，用户与绑定在同一事务内创建，失败整体回滚。
  - 扩展 `POST /api/iam/users/:id/reset-password`（`admin.iam.user:reset-password`）：`password` 省略/留空时随机生成 7 天有效的临时密码并仅返回一次；提供 `password` 时按手动设置的临时密码生效（至少 8 位且不能与当前密码相同）；两者均吊销目标用户会话并强制重新登录改密。
  - `@comlino/ui-admin` 的 `comlino.console.users` 升级为「用户管理」，支持新建用户、角色多选、密码状态展示、随机/手动重置密码及结果展示；新增 `comlino.admin.change-password` 改密页与登录页跳转逻辑。
  - `examples/admin` 与 `examples/admin-portal` 增加用户管理演示、operator 角色用户创建/重置权限及端到端验证流程。
- **数据库**
  - 新增日期版本 `2026-12-21_01-password-change-required`（`schemaVersion` 4，三方言）：为 `adm_user` / `ptl_user` 增加 `password_change_required`。

### 修复

- 修复 Admin realm 浏览器 Cookie 会话的空数据域被解析为 `none` 的问题：非 Portal realm 保持 realm 默认 `system`，管理页面与 `/api/iam/*` 等接口可正常授权。

### 变更

- 根工程、全部 `@comlino/*` 发布包与 CLI 版本同步升级为 `0.3.3`。

### 升级说明

- 已有数据库需执行对应方言的 `schemas/database/versions/2026-12-21_01-password-change-required/<dialect>/upgrade.sql`；全新安装的 `schemas/database/latest/` 与 CLI 模板已包含该字段。
- 使用 `@comlino/ui-admin` 的 Admin 应用需在应用 sitemap 中增加隐藏的 `/change-password` 菜单项并配置 `login` 裸布局；可参考 `examples/admin` 与 `examples/admin-portal`。

## [0.3.2] - 2026-12-21

### 新增

- 默认数据库脚本改为版本化管理：`schemas/database/latest/` 保存由 ORM 生成的三种数据库方言全量快照与 `manifest.json`，`schemas/database/versions/<YYYY-MM-DD>_<NN>-<slug>/` 保存只追加的三方言增量升级脚本与校验和，`versions/index.json` 汇总连续 `schemaVersion` 和校验和；`pnpm schema:generate` 会校验历史版本不可变并同步 CLI 数据库模板。
- 支持通过 `security.cookie.names` 配置登录会话、CSRF 与作用域 cookie 名称
  （`session` / `csrf` / `tenant` / `workspace` / `project`）；未配置的项沿用
  `comlino_*` 默认值，非法名称或解析后重复会在配置加载时被拒绝，便于同主机不同端口的
  多个服务隔离 cookie。
- 新增公开端点 `GET /api/runtime-config` 返回解析后的 `cookieNames`；`@comlino/ui-modules`
  新增 `loadRuntimeCookieNames()`、`configureCookieNames()`、`getCookieNames()` 与
  `DEFAULT_COOKIE_NAMES`，CSRF/作用域辅助函数自动使用运行时配置的名称，CLI 生成模板与
  示例前端入口在渲染前加载该配置。
- 新增数据库 Schema 版本管理规范文档，并同步到 `cml-check`、`cml-dev`、`cml-scaffold` 技能及 `AGENTS.md`。

### 变更

- 各示例分别配置短前缀 Cookie 名称：`admin_*`、`adm_*`、`ptl_*`、`multi_*`、`proj_*`、`ws_*`，避免同主机不同端口部署时互相覆盖登录态；示例客户端统一使用 `ui-modules` 的 Cookie 辅助函数，示例 README 与端到端测试同步更新。
- `examples/admin-portal` 打包部署产物目录由 `release/` 改为 `distribution/`，打包的 `.tgz` 输出到该目录并由 `.gitignore` 忽略。
- 根工程、全部 `@comlino/*` 发布包与 CLI 版本同步升级为 `0.3.2`。

## [0.3.1] - 2026-12-19

### 变更

- 同步更新 v0.3.0 数据域隔离相关的 README、CLI、Service、Console、Web、Portal、Admin、技能规范与开发者说明，补充会话级数据域、`ScopeAccessHandler`、`DataRepository`、`dataScope` 与升级路径说明。
- 根工程、全部 `@comlino/*` 发布包与 CLI 版本同步升级为 `0.3.1`；本版本无运行时行为变更。

## [0.3.0] - 2026-12-15

### 新增

- **会话级数据域隔离**
  - `ptl_session` / `adm_session` 新增 `tenant_id`、`workspace_id`、`project_id`、`scope_version`、`scope_updated_at`，服务端 session 成为当前租户/工作空间/项目的权威来源。
  - 新增 `ScopeAccessHandler`，在进入业务 handler 和资源授权前校验租户、成员关系、工作空间/项目父子链及可选的空间/项目成员关系，并签发带 brand 的 `VerifiedDataScope`。
  - `RouteDefinition` 新增 `dataScope` 声明（`tenant` / `workspace` / `project` / 带原因的 `none`），支持 `workspaceMembership` / `projectMembership` 额外校验。
  - `AuthProvider` 新增 `authenticateIdentity` / `commitScope`，`RouteRequest` 新增 `session`（包含 session id 与数据域）。
  - `@comlino/core/database` 新增 `DataRepository`、`entityScopeOf`、`validateEntityScopeCatalog`；`DatabaseService` 新增 `repository()`、`globalRepository()` 与 `runAsSystem()`。
  - `@comlino/console` 新增 `requireVerifiedScope()`，确保仓库只接受已通过归属校验且资源码匹配的数据域。
  - `@comlino/ui-modules` 新增 `SCOPE_CHANGED_EVENT`，`switchScope()` 结果新增 `scopeVersion`，便于页面在切换数据域后刷新已挂载的 `dataSources`。
- **CLI 与文档**
  - `comlino check` 新增 SCOPE001/SCOPE002/SCOPE004/SCOPE005/SCOPE006 架构检查，覆盖空作用域 `boundaryRepository`、直接 `db.em()/db.raw` 访问、从 cookie 读取数据域、在端点中调用 `runAsSystem()`，以及缺少 `dataScope` 声明的 scoped resource 端点。
  - 新增 `docs/tenant-data-isolation-design.md` 与 `docs/tenant-data-scope-inventory.md`，记录数据域隔离设计、实体归属清单和升级边界。
- **示例**
  - `examples/multi-tenant-portal`：新增全栈扩展与 Pactor/Vite 前端壳，包含企业产品领域（`demo_mt_product` 三方言迁移）、邀请成员与接受邀请、租户选择/产品/接受邀请页面，以及端到端测试。
  - `examples/workspace-portal`：新增工作空间角色（`workspace-admin` / `workspace-member` / `workspace-viewer`）及成员角色表/迁移、空间笔记与空间报表接口（要求 `workspaceMembership`）、Rail 导航与用户菜单、工作空间列表/详情/成员/操作/报表页面，以及角色与报表隔离端到端测试。

### 变更

- 数据域解析改为以服务端 session 为准，cookie 只作浏览器镜像：session 与 cookie 不一致时按 session 解析、记录 `SCOPE_STALE` 警告并通过 `Set-Cookie` 回写；URL 查询参数中的 `tenantId` / `workspaceId` / `projectId` 不再参与作用域解析。
- `POST /api/auth/scope` 切换数据域时先经 `ScopeAccessHandler` 校验归属，再持久化 session 并返回新的作用域 cookie；响应体新增 `dataScope` 与 `scopeVersion`，HTTP 响应新增 `x-comlino-scope-version` 头。
- 登录响应新增 `dataScope`；仅有一个 ACTIVE 租户成员关系时自动选中该租户，否则保持 `none` 并清理作用域 cookie。Portal realm 未选择数据域时解析为 `none`（fail closed），Admin realm 保持 `system`。
- 新增 `security.scopeHeaders` 配置（`any` / `service-only`），默认 `any`；设为 `service-only` 时用户身份不能通过 `x-comlino-*` 头覆盖数据域，仅服务/系统身份可用。
- 数据范围过滤改由实体继承关系决定（`TenantEntity` → tenant、`WorkspaceEntity` → workspace、`ProjectEntity` → project、其余 → global）；IAM 不再硬编码租户/工作空间/项目谓词。
- `BoundaryRepository` 写入时拒绝请求数据与作用域字段冲突；scoped 仓库创建实体时拒绝请求体携带归属字段，归属字段由服务端写入。
- 根工程、全部 `@comlino/*` 包与 CLI 版本同步升级为 `0.3.0`；扩展兼容范围更新为 `comlino: ^0.3.0`、`pactor: ^1.76.0`。
- Pactor 依赖升级至 `1.76.0`（示例与 CLI 模板），并同步更新示例导航/主题演示；各示例端口调整为 `8100`–`8105`。

### 安全

- 数据域归属校验在资源授权和业务 handler 之前执行：匿名访问受保护路由返回 401，跨租户、非成员或不属于当前链路的资源返回 404，停用对象返回 403，且拒绝事件写入 `SCOPE_DENIED` 审计。
- 显式系统级访问必须通过 `DatabaseService.runAsSystem({ reason, actor })`，要求非空原因并记录 `SCOPE_SYSTEM_ACCESS` 审计。
- `ScopeAccessHandler` 校验租户成员、租户状态、工作空间/项目归属与状态以及可选的空间/项目成员关系，防止通过手改 cookie 或 URL 参数越权访问其他租户/空间/项目数据。
- 旧 session（`scope_version < 0`）首次访问带 `dataScope` 的路由时仍按 cookie 回退校验，验证通过后把结果写回 session。

### 升级说明

- 已有数据库需分别执行对应方言的升级脚本：`schemas/database/versions/2026-12-15_01-session-scope/{sqlite,mysql,postgresql}/upgrade.sql`（`schemaVersion` 3），为 `ptl_session` / `adm_session` 增加数据域字段并将存量 session 的 `scope_version` 标记为 `-1`；全新安装的 `schemas/database/latest/` 快照与 CLI 模板已包含这些字段。
- 自定义扩展若使用租户/工作空间/项目作用域，需要在 scoped resource 端点上声明 `dataScope`，并使用 `db.repository(entity, VerifiedDataScope)` / `db.globalRepository(entity)` 替代直接 EntityManager 或空作用域仓库；不使用 URL 查询参数选择数据域。
