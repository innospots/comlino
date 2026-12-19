# Workspace 示例

单 Tenant + Workspace 场景。`profile: 'single'`，启用 workspace，关闭 project。

这个示例不只演示 DSL 页面：`packages/demo` 是一个完整的 workspace 级全栈扩展包，
包含领域实体、Repository、Service、HTTP Endpoint、数据库迁移、Pactor 页面、
自定义 React 组件、自定义样式和自定义图片，并会被打成可安装的 `.tgz`。

## 目录

```text
examples/workspace-portal/
├── apps/portal/
│   ├── index.html
│   ├── vite.config.ts                    # Pactor SPA 构建，读取扩展模块
│   ├── config/application.{dev,prod}.yaml
│   ├── src/server/app.ts                 # createWorkspacePortalApp
│   ├── src/server/main.ts                # 生产入口，serveClient: true
│   ├── src/server/dev.ts                 # API + Vite 同端口开发
│   ├── src/server/yaml/                  # shell 页面、布局、菜单
│   ├── src/web/                          # Pactor host、scope 解析、HTTP adapter
│   └── test/app.test.ts
├── packages/demo/
│   ├── extension.yaml                     # 扩展清单，backend + frontend + migrations
│   ├── pactor.module.json                 # Pactor module 清单
│   ├── config/{schema.json,defaults.yaml}
│   ├── migrations/{sqlite,mysql,postgresql}/001_init.sql
│   ├── public/logo.svg                    # 自定义图片，打包进模块资源
│   ├── src/server/note/                  # 业务功能：note
│   │   ├── domain/{constants,entity,model,request,status,vo}/ # 常量、实体、模型、请求、状态码、VO 分文件
│   │   ├── repository/
│   │   ├── service/
│   │   └── endpoint/                     # 一个 endpoint 一个文件
│   ├── src/client/note/                  # 组件 / props / CSS / messages
│   ├── src/client/workspace/             # 工作空间卡片、详情、成员组件
│   ├── src/pages/note/overview.page.yaml # 使用自定义组件和图片
│   ├── src/pages/workspace/              # 空间列表 / 详情 / 用户页面
│   └── test/service.test.ts
├── config/extensions.portal.yaml + lock
├── data/ extensions/
└── package.json
```

固定 Tenant：`demo-team`（TEAM）。

## 导航与工作空间页面

应用壳使用 Pactor `Navigation` 的 Rail 布局：左侧是图标导轨，悬停时展开全高
一级菜单（图标 + 文案），账户入口固定在底部 `UserMenu`（个人资料 / 登录会话 /
个人偏好 / 主题 / 退出登录）。菜单仍由 app 的 `sitemap.yaml` 拥有，模块只提供
页面与路由。

`packages/demo` 提供工作空间管理页面，全部直接调用 Portal 的 workspace API 与示例扩展接口：

| 页面 | 路由 | 接口 |
|---|---|---|
| 空间列表/管理 | `/demo/workspaces` | `GET/POST /api/workspaces`、`POST /api/auth/scope`、`PUT /api/workspaces/:id/members/:userId` |
| 空间详情 | `/demo/workspaces/:workspaceId` | `GET /api/workspaces`、`GET /api/workspaces/:id/members`、`GET /api/auth/me` |
| 空间成员与角色 | `/demo/workspaces/:workspaceId/users` | `GET /api/iam/users`、`PUT/DELETE /api/workspaces/:id/members/:userId`、`GET/PUT/DELETE /api/modules/example.workspace.demo/workspaces/:id/member-roles` |
| 空间操作 | `/demo/workspaces/:workspaceId/operations` | `GET/POST /api/modules/example.workspace.demo/workspaces/:id/notes` |
| 空间报表 | `/demo/workspaces/:workspaceId/report` | `GET /api/modules/example.workspace.demo/workspaces/:id/report` |

空间管理页创建空间后会自动把创建人加入空间并记录为“空间管理员”。成员与角色页支持
添加租户成员、移除成员、设置角色：

- `workspace-admin`：空间管理员，可管理成员、管理空间笔记、查看报表；
- `workspace-member`：空间成员，可新增空间笔记、查看报表，但不能管理成员；
- `workspace-viewer`：只读成员，只能查看成员列表、笔记与报表。

角色权限由 IAM 的 workspace 作用域绑定控制；页面根据当前权限显示/隐藏或启用操作按钮，
接口和数据层仍独立校验。租户内仅被加入空间的用户拥有空间角色与基本空间列表权限。

空间报表与空间操作接口同时要求 `workspaceMembership: true`：只有当前空间的成员可以
访问；非空间成员即使切换到该空间，也看不到报表页面入口（菜单/页面资源被过滤），直接
调用接口返回 404。

Workspace 管理接口是 tenant scope，而模块笔记/报表是 workspace scope（端点声明
`dataScope: { require: 'workspace', workspaceMembership: true }`）。前端 shell 会在
访问 `/demo/workspaces/:workspaceId/...` 时先调用 `POST /api/auth/scope`，把服务端
session 数据域更新为该 workspace 并同步 `comlino_workspace` cookie 镜像。

## 全栈模块

| 层 | 内容 | 位置 |
|---|---|---|
| 领域实体 | `WorkspaceNoteEntity extends WorkspaceEntity` | `src/server/note/domain/entity/workspace-note.entity.ts` |
| 数据访问 | `WorkspaceRepository`，资源 `example.workspace.demo.note:manage` | `src/server/note/repository/workspace-note.repository.ts` |
| 领域服务 | 列表 / 创建 / 输出视图转换 | `src/server/note/service/workspace-note.service.ts` |
| 模块 API | `GET/POST /api/modules/example.workspace.demo/notes`，scope `workspace` | `src/server/note/endpoint/{list-notes,create-note}.endpoint.ts` |
| 数据库 | `demo_workspace_note`，含 tenant/workspace 外键列 | `migrations/` |
| 前端 | `WorkspaceNoteBoard` React 组件 + 独立 CSS | `src/client/note/` |
| 图片 | `public/logo.svg`，构建后由 Pactor 写入模块资源路径 | `public/` |

页面访问需要 workspace resource 权限。首次注册的用户会成为固定 Tenant 的 owner，
自动获得当前已安装扩展声明的 workspace 资源；service 代码还会把
`tenantId` / `workspaceId` 自动写入实体。

## 构建、打包、安装

```bash
cd examples/workspace-portal

pnpm build        # demo server + Pactor module + pack tgz + install + app SPA/server
pnpm setup        # 同 build
pnpm dev          # http://127.0.0.1:8104
```

`pnpm build` 的执行顺序：

1. `packages/demo`：`tsc` 编译后端，`pactor module build` 编译页面/组件，产出
   `packages/demo/dist/example.workspace.demo-0.1.0.tgz`。
2. `comlino extension install ... --target portal` 安装扩展；`extension plan/apply`
   写入 `config/extensions.portal.lock.yaml` 和 `extensions/`。
3. `apps/portal`：Vite 读取已安装模块，生成 `dist/web`；`tsc` 生成
   `dist/server`。

只打包模块：

```bash
pnpm pack:packages
```

只安装扩展：

```bash
pnpm install:extensions
```

## 使用

1. 启动 `pnpm dev`。
2. 打开 `http://127.0.0.1:8104`，首次使用在 `/login` 页注册新账号
   （例如 `wsdemo` / `<strong-password>`）。
3. 使用 API 创建一个 workspace；shell 会在启动时选出第一个 ACTIVE
   tenant/workspace，调用 `POST /api/auth/scope` 更新服务端 session 数据域并同步
   cookie 镜像。之后模块请求不需要任何 scope header。

```bash
# 0) 登录，把两个 cookie 存进 curl 的 cookie jar
curl -s -c cookies.txt -H 'content-type: application/json' \
  -d '{"username":"<user>","password":"<password>"}' \
  http://127.0.0.1:8104/api/auth/login

# 每个写请求都要回显 CSRF token（cookie 认证的双提交）
CSRF=$(awk '$6=="comlino_csrf"{print $7}' cookies.txt)

# 1) 让服务端记住租户选择（写入 session，并返回 comlino_tenant cookie 镜像）
curl -s -b cookies.txt -c cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"tenantId":"<tenant>"}' \
  http://127.0.0.1:8104/api/auth/scope

# 2) 创建 workspace（数据域来自服务端 session，cookie 为镜像）
curl -s -b cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"code":"demo","name":"Demo"}' \
  http://127.0.0.1:8104/api/workspaces

# 3) 收窄到 workspace，然后读模块 API
curl -s -b cookies.txt -c cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"tenantId":"<tenant>","workspaceId":"<workspace>"}' \
  http://127.0.0.1:8104/api/auth/scope

curl -s -b cookies.txt http://127.0.0.1:8104/api/modules/example.workspace.demo/notes
```

数据域保存在服务端 session，cookie 只是显示镜像：刷新、前进后退和链接都沿用同一
session 数据域，URL query 参数被忽略；脚本化调用仍可用
`x-comlino-tenant` / `x-comlino-workspace` header（默认 `security.scopeHeaders: any`；
`service-only` 时仅 service/system 身份生效）。

Rail 导轨中的「工作空间」悬停展开后点击进入空间列表，即可创建空间并进入详情/
成员页；「工作空间笔记」打开模块笔记页面。页面中的图片地址形如
`/modules/example.workspace.demo/0.1.0/logo.svg`，由模块资源 mount 提供。
开发模式下 `/modules` 已列为框架保留前缀，不会被 Vite middleware 的 SPA
fallback 抢走。

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-workspace` | 同 |
| `server.port` | 8104 | 8104 |
| `database.driver` | sqlite | mysql |
| `security.authKeyRef` | `PORTAL_AUTH_KEY` | 同 |
| `web.clientRoot` | `./dist/web` | 同 |
| `web.modules` | `@comlino/ui-shared`、`@comlino/ui-portal` | 同 |

`pnpm start` 使用 prod 配置和 `dist/server/main.js`，需要可用的 MySQL。仅验证
本地静态产物时，可以用 dev profile 直接运行构建后的服务端：

```bash
pnpm build
cd apps/portal
COMLINO_PROFILE=dev node --env-file-if-exists=../../.env dist/server/main.js
```

## 测试与检查

```bash
pnpm test        # demo service tests + app startup + 角色/报表 API 端到端测试
pnpm typecheck   # demo server + app web/server/test
pnpm check       # 架构检查
```

`apps/portal/test/workspace-roles.e2e.test.ts` 覆盖：创建两个空间、成员添加、角色设置、
不同角色（只读/成员/管理员）的接口权限与页面按钮过滤、空间操作笔记、空间报表隔离以及
非空间成员无法访问报表页面/接口。

## 启动初始化

`bootstrapPortal(..., { tenantMode: 'single', tenant: exampleTenant })`。没有
`apps/portal/config/bootstrap` 文件时跳过；用户 provision 到固定 Tenant，角色在该
Tenant 内创建/绑定。

## 认证与 scope 流程

```text
POST /api/auth/register            -> 首个用户自动创建/加入固定 Tenant
POST /api/auth/login               -> Set-Cookie: comlino_session, comlino_csrf
GET  /api/tenants                  -> 调用方可见的 tenant
POST /api/auth/scope {tenantId}    -> 更新 session 并返回 Set-Cookie: comlino_tenant 镜像
POST /api/workspaces               -> 由服务端 session 数据域定位 tenant
GET  /api/workspaces
POST /api/auth/scope {tenantId, workspaceId}
                                   -> Set-Cookie: comlino_workspace
GET  /api/modules/example.workspace.demo/notes   -> 由服务端 session 数据域定位 scope
```

`POST /api/auth/scope` 每次都经 `ScopeAccessHandler` 重新校验 membership 与父子关系，
成功后更新 session 数据域并返回 cookie 镜像；失败的切换不改变 session 或 cookie。cookie
只表达显示选择，不构成授权；手改 cookie 不会改变 session 数据域。

`/api/workspaces/:id/projects` 未注册（project capability 关闭）。
