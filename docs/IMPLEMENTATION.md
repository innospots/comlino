# 实现说明

本文记录工程实现与设计基线的对应关系、自动化测试覆盖，以及依赖上游版本、仍保留为适配边界的部分。

## 当前测试矩阵

| 测试套件 | 覆盖内容 |
|---|---|
| `packages/core/test/id.test.ts` | 3 位业务前缀 + 12 位 Base36 Snowflake、长度、序列/时钟回拨、非法前缀和实体前缀校验 |
| `packages/core/test/length.test.ts` | 2 的幂字段长度规范、非法长度拒绝、ORM 启动校验 |
| `packages/base/test` | 状态码注册表、异常安全载荷、Result/PageResult、分页/排序白名单、Scope 包含、Predicate 校验/求值/复杂度限制、i18n locale 解析、OTP 事件契约（`identity.otp.send`）、树环检测 |
| `packages/core/test` | 配置合并/环境变量/Schema（含 `security.otp`）/prod 保护、日志脱敏/ALS、i18n 回退/冲突、AES-GCM envelope/篡改/AAD/轮换、Argon2id、Token 签名、脱敏、Secret purpose/scope、缓存 TTL/版本、本地存储穿越/Range、调度 single-flight/取消、Executor 并发/重试/取消、贡献冲突/target/freeze、应用顺序/释放/失败 readiness、SQLite 实体继承、Scoped Repository、实体数据域 `DataRepository`（继承级别/`globalRepository`/`none` 拒绝/作用域字段保护/跨租户 404/乐观锁/软删除/回滚/`runAsSystem` 原因与审计）、迁移 checksum/不可变 |
| `packages/service/test` | requestId/Scope selector（URL query 永远忽略、malformed header 拒绝、malformed cookie 跳过）、路由声明/freeze/重复/资源码/路径编码/重复参数、`dataScope` 声明校验（public 路由声明非 none 拒绝）、401 不执行 handler、默认拒绝、资源授权/brand、`ScopeAccessHandler` 归属与可选 workspace/project 成员校验、旧 session 校验后写回、`scopeHeaders: service-only`、Portal 无选择 `none`、400 body/header/timezone 校验、CSRF、CORS wildcard、CSP、OpenAPI result/native/stream/SSE/204、健康检查/404、审计成功/失败与 captureFields、stream filename、未知异常不泄漏、native/SSE、CSV/SSE 安全、静态资源/SPA/路径穿越 |
| `packages/console/test` | 注册/登录/Session、OTP 服务（发送/查询/校验/消费/作废、冷却/过期/锁定/跨 realm 隔离、仅存摘要与事件载荷）、基础注册（邮箱/手机号/用户名账号标识与唯一冲突）、通用密码重置与联系方式绑定模板（开关、防枚举、事务消费）、租户创建 + owner 角色、owner 转移 IAM 绑定、personal/single provision、TenantProfile、跨租户与跨 application 隔离、用户列表/停用、IAM 角色/Grant/Binding tenant 过滤与 system role 保护、作用域切换 membership/父子链校验与伪造 cookie 拒绝、登录清理继承作用域 cookie、导航过滤/父子解析/移除停用、设置优先级/security floor/realm 隔离/非法 scope、字典同步/租户覆盖去重、空间/项目唯一性、审计幂等 |
| `packages/portal/test` | 默认完整兼容装配、personal/single/saas/custom profile 的组件/实体过滤、custom 显式最小默认值、personal/single 注册 provision、profile 登录不覆盖、Portal 注册验证码/注册/联系方式绑定/密码重置服务与 HTTP 端到端（含匿名 401、旧会话失效、跨 realm code 拒绝） |
| `packages/extensions/test` | Manifest Schema/语义/路径安全/版本不一致/缺失文件、不可变制品库/幂等/篡改/未签名策略、TGZ 打包/解包/integrity、依赖顺序/可选/环/缺失、plan diff/无副作用、激活状态机/持久化/target 隔离/失败/cascade、desired+lock roundtrip |
| `packages/web/test` | 页面/sitemap/fragment/menus 加载、重复/非法 DSL、非法资源/sitemap path/menu、缺失/symlink root、非法 fragment、Module 注册、Manifest V1 解析（路径穿越/绝对路径/symlink/basePath/id 不匹配）、sitemap 聚合过滤（401/403/404）、模块静态资源映射 |
| `packages/cli/test` | create web/server skeleton、profile/service skeleton、非空目录拒绝、点分隔扩展 ID、domain skeleton、validate/pack/install/enable/plan/apply/disable/uninstall、Git host/ref 安全拒绝 |
| `tests/plugin-integration.test.ts` | 安装后的扩展贡献资源/导航/页面/组件，无需改应用即可注册路由；owner 自动授权；未认证拒绝 |
| `tests/admin.test.ts` | Admin realm/preset、Console capability 裁剪、运营账号 bootstrap、运营租户/用户接口 |
| `packages/admin/test/identity-otp.test.ts` | Admin 联系方式绑定（`adm_user`）、忘记密码/重置（`adm_*`，旧密码拒绝/新密码登录）、`AdminUserService` 创建带手机号用户与唯一冲突 |
| `packages/admin/test/admin-user-classification.test.ts` | `adm_user` 用户类型默认 `opt`、自由 `userType`/`realm` 持久化与读取、`AdminUserRepository` 查询、超长校验拒绝 |
| `tests/database-schema.test.ts` | 默认 SQLite DDL 实际执行（含 `cm_otp` 与 `phone_normalized`）、迁移表、DML 幂等、MySQL/PostgreSQL 表/索引目录一致性、`schemaVersion` 6 三方言升级版本校验和 |
| `examples/multi-tenant-portal/apps/portal/test` | 注册/登录 `dataScope`、创建企业、切换企业写入 session `tenant_id`/`scope_version` 并返回 cookie 镜像、伪造 cookie 不改变数据域、企业产品隔离、邀请/接受邀请与退出重登 |
| `examples/workspace-portal/apps/portal/test` | 空间创建、成员角色（admin/member/viewer）、空间笔记与报表隔离、`workspaceMembership` 拒绝非成员访问 |

全部执行：`pnpm test`；编译：`pnpm build`。

## 运行时强制不变量

- 所有字符串列长度必须为 2 的幂；`createOrm()` 启动校验失败即拒绝。
- 具体实体必须定义自己的主键字段名并覆写 `static idPrefix()`；主键为 62-bit Snowflake 的 12 位 Base36（总长 16），数据库列固定 32，同一进程同毫秒内 sequence 单调递增。
- 贡献在组件挂载前冻结。重复的资源/状态码/实体表/Module id 会导致启动失败；
  页面/导航需要显式 `override`。
- 数据库服务只有在 ORM 初始化完成后才注册（测试/开发执行 `createSchema` 时在
  schema update 之后）；依赖组件不会在表初始化过程中查询数据库。
- 应用启动等待组件异步 `apply` 完成，而不仅是 Cordis fiber 状态；失败时按逆序释放已启动组件。
- HTTP 只挂载 `ApiRegistry` 中的路由；`onRoute` 拒绝未声明路由。health/docs/static/模块 assets
  通过受控 system route 与框架自有静态挂载登记。dev 中间件（Vite）不经过 `/api`、`/health`、
  `/docs`、`/assets`、`/ws`，不能遮蔽已声明路由。
- 组件 `apply` 失败会立即让 `ComlinoApplication.start()` reject（不等待依赖其服务的组件），
  避免依赖方永久挂起。
- `AuthorizationContext` 由 IAM 签发并带内部 brand，Repository 校验。资源不匹配、
  无 ALLOW grant、显式 DENY、绑定过期/撤销、角色/资源 inactive、租户/membership
  不匹配、授权 scope 宽于请求 scope 全部 fail closed；IAM 不再生成 tenant/workspace/
  project 行谓词，数据域行过滤由 `DataRepository` 按实体继承关系和 `VerifiedDataScope`
  强制。
- Session（`ptl_session` / `adm_session`）保存 `tenant_id`/`workspace_id`/`project_id`/
  `scope_version`/`scope_updated_at`；浏览器数据域以 session 为准，scope cookie 仅作镜像
  和旧 session 兜底，URL 查询参数永不参与解析；旧 session（`scope_version < 0`）首次
  归属校验通过后写回 session。
- 声明非 none `dataScope` 的路由在资源授权与 schema 校验前执行 `ScopeAccessHandler`：
  未认证返回 401，非成员/不属于父子链/已停用对象返回 404/403；`route.dataScope` 的
  `workspaceMembership`/`projectMembership` 额外校验成员关系；拒绝事件写 `SCOPE_DENIED`。
  `ScopeAccessHandler` 未配置时 scoped 路由 fail closed；注册期拒绝 public 路由声明数据域
  以及非 GET/HEAD 的非 resource 数据域路由。
- 只有 `ScopeAccessHandler` 签发且带 brand 的 `VerifiedDataScope` 可传给
  `DatabaseService.repository()`；`globalRepository()` 只接受 global 实体；scope 字段由
  服务端填充并拒绝请求体覆盖；`BoundaryRepository` 写入冲突 scope 字段失败。
- `DatabaseService.runAsSystem({ reason, actor }, fn)` 要求非空 reason 并触发
  `SCOPE_SYSTEM_ACCESS` 审计；HTTP 端点不得调用（CLI SCOPE006）。
- 审计使用稳定 eventId；登录与操作审计分表；技术日志默认不记录 request/response body。

## 有意保留的边界 / 后续工作

1. **MySQL/PostgreSQL 集成测试**：SQL 生成、迁移和适配器已实现；CI 必须连接真实
   数据库验证账号授权、连接池、collation、DDL 非事务性和备份恢复。
2. **Pactor Module Pack descriptor**：已实现 Manifest V1 读取（`packages/web/src/pactor/module-pack.ts`）——
   读 `dist-module/manifest.json`，页面命名空间化为 `<manifest.id>:<pageId>`，路由加 `basePath` 前缀，
   assets 挂 `/modules/<id>/<version>/`；无 `dist-module/` 的包回退扫描 `yaml/`、`module/yaml/`。
   已用真实 Pactor Module 产物验证解析，fixtures 在 `packages/web/test/module-pack.test.ts`。
3. **Vite dev middleware**：`HttpServerOptions.middleware` 已支持同端口挂载（惰性加载
   `@fastify/middie@^9`），`HttpServer.httpServer` 暴露共享 listener 供 HMR upgrade；
   `/api`、`/health`、`/docs`、`/assets`、`/ws` 永不经过中间件。客户端构建通过
   `@comlino/ui-modules/vite` 的 `virtual:comlino-modules` 生成静态 import，并在构建时写
   `comlino-modules.json` 指纹；启动时 `assertClientBundleFresh()` 校验模块集合。
4. **在线代码安装**：激活采用 restart 模式（设计 A07）。`apply` 只写 lock，不执行迁移；
   迁移由独立 migration job 执行，部署控制器随后重启应用，不通过 HTTP 安装任意代码。
5. **当前阶段范围**：Organization 域、File 域、DataPolicy 持久化、API Key、独立安全
   事件审计、MFA/SSO/OIDC、S3/Redis/Vault/OTel、通知、外部连接器、限流和
   Idempotency-Key 不在当前工程范围；不为这些能力保留路由、表或 provider 设计。
6. **Pactor 客户端构建**：服务端 Host 已输出 Pactor 原生 `SitemapResource`（`/api/sitemap`）与
   `PageResource` 信封（`/api/pages/:id`）；客户端构建已生成模块静态 import、执行 `vite build`，
   并写 `comlino-modules.json` 指纹。
7. **签名信任根**：`ArtifactStore` 支持 Ed25519 签名并拒绝未知 key；部署必须提供外部
   信任根。CLI 开发安装可显式允许 unsigned。
8. **CLI release 边界**：`comlino release` 生成 per-realm tgz + SHA-256；不内置 SBOM、
   签名或运行时 `node_modules`。生产部署包由制品流水线补入这些内容。
9. **Framework baseline migration**：`db migrate` 首次创建 schema 并记录 baseline；
    已存在的框架升级仍需独立版本化迁移，不能把 baseline 当作全部升级历史。

## 已知未实现 / 债务

- 扩展 Manifest 的 `configuration.schema` / `defaults` 目前只做校验，运行时尚未合并到配置。
- Admin 没有扩展部署状态/激活详情页面；CLI 仍负责安装、plan、apply 与诊断。
- 部分存量 Admin/Portal endpoint 尚未补 `summary`/`tags`，query-only 路由的 schema 覆盖也不完整。
- HTTP 路由审计在响应阶段写入；IAM/角色/租户业务审计还没有全部做到与业务事务同事务。
- `db.em()`/`db.raw` 仍作为兼容/内部表面保留（CLI 数据库工具、core 数据库内部与旧测试）；
  业务请求路径应使用 `DataRepository`/`globalRepository` 或显式边界仓库。旧的
  `BaseRepository`/`TenantRepository`/`WorkspaceRepository`/`ProjectRepository` 保留给
  `AuthorizationContext` 调用方并改为从实体继承推导 scope 字段；Console 的请求级
  workspace/workspace-member/project 仓库已迁移到 `DataRepository`。
- 已有部署升级到 `0.3.0` 需执行对应方言的 `schemas/database/versions/2026-12-15_01-session-scope/<dialect>/upgrade.sql`；`multi-tenant-portal`
  已包含 Pactor/Vite 前端壳与全栈示例扩展，`workspace-portal` 已包含空间角色/操作/报表页面。
- `comlino check` 已实现 SCOPE001/002/004/005/006 数据域架构检查，但 `packages/cli/test`
  尚未加入对应回归用例；`packages/base/test` 也尚未补充 `none`/`VerifiedDataScope` 独立单测。

## 值得注意的实现选择

- Console 的 Admin/Portal 身份、IAM、导航、审计表使用 `adm_`/`ptl_` 前缀；
  共享目录/数据表使用 `cm_`。
- Membership 放在 tenant 域（`MembershipEntity`、`InvitationEntity`），因为创建租户
  必须与 owner membership、owner role/grant 在同一事务完成。
- minimal 示例有意关闭技术组件；完整应用必须配置密钥，缺失时 fail closed。
- CLI 生成应用只在 dev 打开 `createSchema`；生产必须用 migration owner 执行
  `comlino db migrate`。
