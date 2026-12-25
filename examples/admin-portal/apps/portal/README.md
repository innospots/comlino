# Portal Realm Shell

Portal 端的运行壳。它只负责启动服务、托管 Pactor SPA、加载扩展和提供 shell
页面/菜单；所有业务接口、实体、领域服务和业务页面都来自 `packages/`。

## 1. 功能边界

### 本 app 负责

- Portal 进程装配：`createPortalPreset()` + `loadDeployment()`。
- Portal realm 配置：端口、数据库、Auth Key、locale、扩展文件路径。
- shell 页面：首页、登录页、布局。
- `sitemap.yaml`：Portal 路由和菜单。
- Pactor host：`src/web/host/App.tsx`、HTTP adapter、个人 tenant 解析。
- 托管构建后的前端和扩展模块静态资源。
- app 级测试。

### 本 app 不负责

- 业务 entity、repository、domain service。
- 业务 endpoint。
- 业务页面 DSL、业务前端组件。
- 业务迁移、业务 i18n。
- 业务模块的安装和启用状态（由 `config/extensions.portal.yaml` 决定）。

业务模块不能要求修改本 app 的源码才能安装。

## 2. 目录

```text
apps/portal/
├── config/
│   ├── application.dev.yaml        # 本地 SQLite
│   └── application.prod.yaml       # 生产 MySQL
├── src/server/
│   ├── app.ts                      # 组合根：preset + deployment
│   ├── dev.ts                      # Vite middleware 同端口 dev
│   ├── main.ts                     # 生产入口
│   └── yaml/
│       ├── sitemap.yaml            # shell 路由 + 菜单
│       ├── pages/{home,login}.page.yaml
│       └── layouts/{admin,login}.layout.yaml
├── src/web/
│   ├── main.tsx
│   ├── styles.css
│   └── host/
│       ├── App.tsx                 # SitemapApp + 模块组件
│       ├── http-adapter.ts         # Comlino Result envelope
│       └── tenant.ts               # personal tenant 解析
├── public/
├── test/
├── index.html
└── vite.config.ts
```

## 3. 运行时组成

`src/server/app.ts` 做三件事：

1. 读取 `config/application.<profile>.yaml`。
2. 用 `loadDeployment()` 加载 `extensions.portal.lock.yaml` 中启用的扩展。
3. 合并 `createPortalPreset()` 的组件和扩展组件，启动一个 HTTP listener。

开发：

- `pnpm dev` 使用 Vite middleware，前端和 API 共用一个端口。
- HMR WebSocket 复用同一个 HTTP server。

生产：

- `pnpm build` 先构建所有包和扩展，再 `vite build` + `tsc`。
- `pnpm start` 使用 `application.prod.yaml` 和 `dist/web` 静态托管。

## 4. 配置

### application.dev.yaml / application.prod.yaml

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example.admin-portal` | 同 |
| `application.realm` | `portal` | 同 |
| `server.port` | 8102 | 8102 |
| `database.driver` | sqlite | mysql |
| `database.connection.filename` | `../../data/application.db` | 环境变量 |
| `web.resourceRoot` | `./src/server/yaml` | 同 |
| `web.clientRoot` | `./dist/web` | 同 |
| `web.modules` | `@comlino/ui-portal`、`@comlino/ui-shared` | 同 |
| `security.authKeyRef` | `PORTAL_AUTH_KEY` | 同 |
| `extensionsRoot` | `../../extensions` | 同 |
| `extensionsFile` | `../../config/extensions.portal.yaml` | 同 |
| `lockFile` | `../../config/extensions.portal.lock.yaml` | 同 |

Portal 使用 `createPortalPreset({ profile: 'personal' })`：注册时自动创建个人
Tenant 和 TenantProfile。`personal` 是 Portal 的租户模式，不是工程名。

### 环境变量

```env
COMLINO_MASTER_KEY=...
PORTAL_AUTH_KEY=...
```

Portal 和 Admin 必须使用不同的 Auth Key。生产配置不要把明文密钥写进 YAML。

### web.modules 的边界

`web.modules` 只放框架 UI 包（`@comlino/ui-portal`、`@comlino/ui-shared`）。
**不要**把业务包写进去：

```yaml
web:
  modules:
    - '@comlino/ui-portal'
    - '@comlino/ui-shared'
```

业务包由 `config/extensions.portal.yaml` 启用。写进 `web.modules` 会绕过扩展启停，
停用扩展后页面仍然会被加载。

## 5. 集成模块

### 5.1 安装依赖与扩展

业务包在 workspace 根安装（本仓库用 `workspace:*`）：

```bash
pnpm add -w @example/profile-portal
```

构建并安装扩展：

```bash
pnpm --filter @example/profile-portal pack
comlino extension install packages/profile-portal/example-profile-portal-0.1.0.tgz --target portal
```

外层 `example.profile.portal` 依赖 `example.profile.core`，所以 core 必须先安装并启用。

### 5.2 启用

编辑 `config/extensions.portal.yaml`：

```yaml
extensions:
  example.profile.core:
    version: 0.1.0
    targets: { portal: true }
  example.profile.portal:
    version: 0.1.0
    targets: { portal: true }
  example.workbench:
    version: 0.1.0
    targets: { portal: true }
```

执行：

```bash
comlino extension plan --target portal
comlino extension apply .plan.portal.json
```

### 5.3 增加菜单

模块提供页面，app 提供导航。在 `src/server/yaml/sitemap.yaml` 引用模块页面：

```yaml
- id: profile-preferences
  type: page
  pageId: 'example.profile.portal:preferences'
  title: 个人资料
  resource: example.profile.preference:read
```

当前 Portal 菜单：

- 首页：shell 页面
- 个人中心 / 个人资料：`example.profile.portal:preferences`
- 个人中心 / 联系方式：`example.profile.portal:contacts`
- 工作台：`example.workbench:dashboard`

### 5.4 前端重建

模块的 client bundle 在构建期静态打包：

```bash
pnpm build
# 或只重建 portal
pnpm --filter @example/portal-app build
```

只改后端页面/接口不需要重建浏览器 bundle；改 client 组件需要重新构建。

### 5.5 模块停用

把 `extensions.portal.yaml` 中对应条目的 `portal` 改为 `false`，重新 plan/apply。
菜单会因为目标页面不存在被自动过滤，不会留下死链。

## 6. 启动初始化（可选）

`@comlino/portal` 的 `bootstrapPortal()` 在启动后读取：

```text
config/bootstrap/roles.yaml
config/bootstrap/users.yaml
```

- 文件不存在时不执行初始化。
- `users.yaml` 中的用户走正常注册流程，自动创建个人 Tenant / TenantProfile。
- Portal 角色是 tenant-scoped：每个用户的个人 Tenant 内创建声明角色，再绑定该用户。
- 已存在的用户不会被重新创建，也不会覆盖密码；重复启动是幂等的。
- `roles.yaml` 的 `administrator: true` 会授予所有 Portal target 资源。

示例账号：

```text
fixture 用户默认 disabled；本地演示请在 bootstrap/users.yaml 替换强密码并设置 enabled: true。
```

## 7. 登录与身份

- 登录页：`src/server/yaml/pages/login.page.yaml`，路由 `/login`，使用 Pactor Login block。
- 登录接口：`POST /api/auth/login`，返回 token/csrfToken、`dataScope` 并设置
  `ptl_session`（由 `security.cookie.names.session` 配置）。
- 注册：`POST /api/auth/register`，自动创建个人 Tenant。
- `src/web/host/tenant.ts` 在挂载 sitemap 前解析当前租户，并调用
  `POST /api/auth/scope` 让服务端把选择写入 session 数据域（权威）并下发
  `ptl_tenant` cookie 镜像。之后 `/api/sitemap`、`/api/pages/:id` 和模块接口由
  服务端 session 数据域定位 scope，URL query 参数与手改 cookie 不改变数据域。
- Portal 缺少 tenant（未登录或没有成员关系）时数据域为 `none`（fail closed），权限为空，
  菜单被过滤，页面回落到公开页，而不是报错。

## 8. 命令

```bash
# 从 workspace 根
pnpm dev:portal
pnpm --filter @example/portal-app build
pnpm --filter @example/portal-app test
pnpm --filter @example/portal-app typecheck

# 在 apps/portal
pnpm dev
pnpm build
pnpm start
```

## 9. 测试

`test/app.test.ts` 覆盖：

- shell 页面匿名可见；
- 未安装模块时模块菜单被过滤；
- 公开菜单标记；
- app sitemap 中的 pageId 可解析；
- client bundle manifest 形状和模块差异。

组合和架构测试在 `examples/admin-portal/tests/`。

## 10. 本地注意事项

- Portal 和 Admin 共享 `data/application.db`；Identity 表分离（`ptl_*` / `adm_*`）。
- Admin 与 Portal 已分别配置 `adm_*` / `ptl_*` 的 `security.cookie.names`；
  同一 host 不同端口同时登录不会互相覆盖 Cookie。
- SQLite 写入并发有限；同时登录/写入可能遇到 `database is locked`，重试或使用 MySQL。
- `scripts/dev.mjs` 先启动 Portal、ready 后再启动 Admin，避免共享库建表竞争。


## 11. 忘记密码与注册演示

- 登录页 `/login` 提供「注册账号」→ `/register`（邮箱 + 邮箱验证码 + 密码）与「忘记密码？」
  → `/forgot-password`；重置页为 `/reset-password`，成功后跳转 Portal 登录页 `/login`。
- 配置 `security.otp.enabled: true` 启用邮箱注册验证码；示例内置 `src/server/otp-log-listener.ts`
  监听 `identity.otp.send` 事件，将验证码与重置链接以 `[otp-demo]` 前缀输出到服务端日志。
- 相关后端接口与配置见 `packages/portal/README.md` 与 `examples/admin-portal/README.md`。
