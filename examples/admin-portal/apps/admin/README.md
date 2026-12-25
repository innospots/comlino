# Admin Realm Shell

Admin 端的运行壳。它负责运营端的进程、身份域、菜单和 Pactor host；Admin 专属
业务接口和页面来自 `packages/profile-admin`，领域/DB 访问来自 `profile-core`。

## 1. 功能边界

### 本 app 负责

- Admin 进程装配：`createAdminPreset()` + `loadDeployment()`。
- Admin realm 配置：端口、共享数据库、`ADMIN_AUTH_KEY`、扩展文件路径。
- Admin 身份域和 bootstrap super-admin。
- shell 页面：管理台首页、布局。
- `sitemap.yaml`：Admin 路由和菜单，包括 platform console / operations 页面。
  登录页本身来自 `@comlino/ui-admin`（`comlino.admin.login`），应用只在菜单里引用。
- Pactor host：`src/web/host/App.tsx`、Admin HTTP adapter（无 tenant header）。
- 托管构建后的前端和扩展模块静态资源。
- app 级测试。

### 本 app 不负责

- 业务 entity、repository、domain service、业务迁移。
- Admin 业务 endpoint 和业务页面。
- 模块启用状态（由 `config/extensions.admin.yaml` 决定）。
- Portal 的业务流程和登录。

Admin 和 Portal 是两个独立进程、独立身份域；Admin 不调用 Portal HTTP，业务数据通过
共享数据库和共享 core 服务读取。

## 2. 目录

```text
apps/admin/
├── config/
│   ├── application.dev.yaml        # 本地 SQLite，共享 data/application.db
│   └── application.prod.yaml       # 生产 MySQL
├── src/server/
│   ├── app.ts                      # createAdminPreset + deployment
│   ├── bootstrap.ts                # 首次创建 super-admin
│   ├── dev.ts / main.ts
│   └── yaml/
│       ├── sitemap.yaml            # admin shell 菜单
│       ├── pages/home.page.yaml    # 登录页由 @comlino/ui-admin 提供
│       └── layouts/{admin,login}.layout.yaml
├── src/web/
│   ├── main.tsx
│   ├── styles.css
│   └── host/
│       ├── App.tsx                 # SitemapApp + 模块组件
│       └── http-adapter.ts         # Comlino Result envelope，无 tenant header
├── public/
├── test/
├── index.html
└── vite.config.ts
```

## 3. 运行时组成

1. 读取 `application.<profile>.yaml`。
2. `loadDeployment` 只加载 Admin target 的扩展（core + profile-admin）。
3. `createAdminPreset()` 装配 Admin 身份域、Console 领域、operations、Web/HTTP。
4. 启动 Admin HTTP listener（8101）。
5. `bootstrap.ts` 在首次启动时按环境变量创建 super-admin，并授予所有 Admin target
   资源（包括 `example.profile.admin.*`）。

开发：

- `pnpm dev` 使用同端口 Vite middleware。
- Admin 前端和 API 共用一个 8101 listener。

生产：

- `pnpm build` 构建所有包和 Admin app。
- `pnpm start` 使用 `application.prod.yaml` 和 `dist/web`。

## 4. 配置

### application.dev.yaml / application.prod.yaml

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example.admin-portal` | 同 |
| `application.realm` | `admin` | 同 |
| `server.port` | 8101 | 8101 |
| `database.driver` | sqlite | mysql |
| `database.connection.filename` | `../../data/application.db` | 环境变量 |
| `web.resourceRoot` | `./src/server/yaml` | 同 |
| `web.clientRoot` | `./dist/web` | 同 |
| `web.modules` | `@comlino/ui-admin`、`@comlino/ui-shared` | 同 |
| `security.authKeyRef` | `ADMIN_AUTH_KEY` | 同 |
| `extensionsRoot` | `../../extensions` | 同 |
| `extensionsFile` | `../../config/extensions.admin.yaml` | 同 |
| `lockFile` | `../../config/extensions.admin.lock.yaml` | 同 |

### 环境变量

```env
COMLINO_MASTER_KEY=...
ADMIN_AUTH_KEY=...
BOOTSTRAP_ADMIN_USERNAME=admin
BOOTSTRAP_ADMIN_PASSWORD=...
```

- `ADMIN_AUTH_KEY` 必须和 `PORTAL_AUTH_KEY` 不同。
- bootstrap 账号只在首次启动创建；已存在时日志显示 `bootstrap admin skipped`。
- 生产环境应替换 bootstrap 密码或禁用 bootstrap。

### 共享数据库

Admin 和 Portal 共享同一个物理数据库：

- Admin 身份表：`adm_*`
- Portal 身份表：`ptl_*`
- 业务表：`profile_preference`、`profile_contact` 共享

两个 app 的 `application.id` 必须一致（`example.admin-portal`），否则 operations
按 applicationId 过滤时看不到 Portal 数据。

### web.modules 的边界

只放框架 UI 包：

```yaml
web:
  modules:
    - '@comlino/ui-admin'
    - '@comlino/ui-shared'
```

业务管理页面由 `config/extensions.admin.yaml` 启用，不要写进 `web.modules`。

## 5. 集成 Admin 模块

### 5.1 安装与启用

```bash
pnpm add -w @example/profile-admin
pnpm --filter @example/profile-admin pack
comlino extension install packages/profile-admin/example-profile-admin-0.1.0.tgz --target admin
```

`example.profile.admin` 依赖 `example.profile.core`；core 必须已安装并启用。

`config/extensions.admin.yaml`：

```yaml
extensions:
  example.profile.core:
    version: 0.1.0
    targets: { admin: true }
  example.profile.admin:
    version: 0.1.0
    targets: { admin: true }
```

```bash
comlino extension plan --target admin
comlino extension apply .plan.admin.json
```

### 5.2 增加菜单

模块页面必须由 app 菜单引用，否则直接访问会 404（Pactor 路由由菜单驱动）：

```yaml
- id: profile-preferences
  type: page
  pageId: 'example.profile.admin:preferences'
  title: 用户资料
  resource: example.profile.admin.preference:list
```

当前 Admin 菜单：

- 管理台：shell 首页。
- 平台管理：用户管理（新建用户、角色分配、随机/手动重置密码）、角色管理、租户、数据字典、
  系统设置、操作审计、登录审计
  - `comlino.console.*` / `comlino.admin.*` 页面。
- 运营：运营管理、租户管理、Portal 用户、Portal 操作审计
  - `comlino.admin.*` 页面。
- 用户运营 / 用户资料：
  - `example.profile.admin:preferences`，自定义组件 `AdminPreferenceTable`。

### 5.3 资源与 scope

Admin 业务资源使用 system scope：

```text
example.profile.admin.preference:list
example.profile.admin.preference:read
```

Admin super-admin bootstrap 会按 `targets: ['admin']` 自动授予这些资源。

### 5.4 前端重建

Admin client bundle 在构建期静态打包；修改 `profile-admin` 的页面或组件后重新构建：

```bash
pnpm --filter @example/admin-app build
# 或根目录 pnpm build
```

## 6. 启动初始化（可选）

`@comlino/admin` 的 `bootstrapAdmin()` 在启动后读取：

```text
config/bootstrap/roles.yaml
config/bootstrap/users.yaml
```

- 文件不存在时不执行初始化。
- 角色是平台 system role；`administrator: true` 会授予所有 Admin target 资源。
- 用户只在缺失时创建，已有用户保留原密码；重复启动是幂等的。
  - 新建 Bootstrap 用户默认 `requirePasswordChange: true`：首次登录只能进入
    `/change-password`，修改成功后必须使用新密码重新登录。
  - `users.yaml` 可为单个用户设置 `requirePasswordChange: false`（仅限受控自动化/测试）。
- 用户角色按 system scope 绑定。
- 仍保留 `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` 环境变量初始化；
  它可以和文件初始化同时使用，首次创建的账号不会重复创建。

示例账号：

```text
fixture 用户默认 disabled；本地演示请在 bootstrap/users.yaml 替换强密码并设置 enabled: true。
```

## 7. 登录与身份

- 登录页：来自 `@comlino/ui-admin` 的 `comlino.admin.login`（Pactor `Login` block
  背景形态，渐变品牌背景 + 悬浮认证卡）。包内默认路径是 `/admin/login`，应用侧在
  `sitemap.yaml` 里用菜单项把它的 `path` 指到 `/login`（即 `web.loginPath` 和客户端
  guard 重定向的目标），并用只含 `PageOutlet` 的 `login` 布局避免套后台外壳。
- 应用自己**不再**声明 `pages/login.page.yaml`：同一个 id / path 只能声明一次，
  重复声明会让加载器启动时报 `Duplicate sitemap entry`。
- 登录接口：`POST /api/auth/login`，返回 token/csrfToken 并设置 `adm_session`
  （由 `security.cookie.names.session` 配置）。
- Admin 请求不依赖 Portal 的租户数据域；运营接口使用 system scope 授权，跨租户查询走显式全局/边界仓库，数据域路由声明 `dataScope`。
- Admin 不共享 Portal 的用户、Token、Session 或 Auth Key。
- 首次管理员由 `BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` 创建。

### Admin 运营用户管理

平台管理 → 用户管理（`comlino.console.users`，菜单标题「用户管理」）演示完整的运营用户生命周期：

1. **新建用户**：填写用户名、显示名称、邮箱、初始密码并多选角色；新用户与角色绑定在同一事务内创建，
   初始密码强制首次登录改密。
2. **随机重置密码**：重置弹窗留空密码，服务端生成 7 天有效的随机临时密码并仅显示一次。
3. **手动重置密码**：重置弹窗填写至少 8 位且不同于当前密码的新密码。
4. **重置后重新登录**：两种重置都会吊销目标用户全部会话；目标用户使用临时密码登录后自动进入
   `/change-password`，修改完成后回到 `/login`，旧密码/旧临时密码失效，必须用新密码登录。

接口与资源：

- `POST /api/iam/users`（`admin.iam.user:create`）
- `POST /api/iam/users/:id/reset-password`（`admin.iam.user:reset-password`，`password` 可省略/留空随机生成）
- `GET /api/iam/users`、`GET /api/iam/users/:id`、`POST /api/iam/users/:id/disable`
- 示例 `operator` 角色已授予用户创建/重置资源；`sys_admin` 通过 `administrator: true` 自动拥有全部资源。

## 8. 命令

```bash
# 从 workspace 根
pnpm dev:admin
pnpm --filter @example/admin-app build
pnpm --filter @example/admin-app test
pnpm --filter @example/admin-app typecheck

# 在 apps/admin
pnpm dev
pnpm build
pnpm start
```

## 9. 测试

`test/app.test.ts` 覆盖：

- Admin shell 页面匿名可见；
- 未安装模块时用户资料菜单被过滤；
- Admin sitemap 引用 `example.profile.admin:preferences`；
- console/admin 页面 id 允许出现。

组合和架构测试在 `examples/admin-portal/tests/`，包括跨 package 边界、endpoint 层级和 i18n 契约。

## 10. 本地注意事项

- Portal 和 Admin 共享 `data/application.db`；不要在两个 app 同时执行 `createSchema`
  以外的 schema 破坏性操作。
- Admin 与 Portal 已分别配置 `adm_*` / `ptl_*` 的 `security.cookie.names`；
  同一 host 不同端口同时登录不会互相覆盖 Cookie。
- SQLite 并发写入有限；同时登录/写入可能遇到 `database is locked`。
- `/tenants`、`/admin/users` 等 console/admin 页面需要在 `sitemap.yaml` 有菜单项才能路由。


## 11. 忘记密码演示

- 示例使用自有登录页 `example-admin-login`（`/login`），提供「忘记密码？」→ `/forgot-password`；
  重置页为独立页面 `/admin/reset-password`，成功后跳转 Admin 登录页 `/login`。
- Admin 不提供自助注册，账号由「平台管理 → 用户管理」创建（支持邮箱与可选手机号）。
- 配置 `security.otp.enabled: true` 启用联系方式绑定验证码；示例内置
  `src/server/otp-log-listener.ts` 监听 `identity.otp.send` 事件，将验证码与重置链接以
  `[otp-demo]` 前缀输出到服务端日志。
- 相关后端接口与配置见 `packages/admin/README.md` 与 `examples/admin-portal/README.md`。
