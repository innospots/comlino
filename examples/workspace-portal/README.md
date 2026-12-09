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
│   ├── src/pages/note/overview.page.yaml # 使用自定义组件和图片
│   └── test/service.test.ts
├── config/extensions.portal.yaml + lock
├── data/ extensions/
└── package.json
```

固定 Tenant：`demo-team`（TEAM）。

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
pnpm dev          # http://127.0.0.1:8094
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
2. 打开 `http://127.0.0.1:8094`，首次使用在 `/login` 页注册新账号
   （例如 `wsdemo` / `Passw0rd!123`）。
3. 使用 API 创建一个 workspace；shell 会自动选择第一个 ACTIVE workspace，
   并把 `x-comlino-tenant` / `x-comlino-workspace` 注入模块请求。

```bash
# 登录后从 /api/tenants 取 tenant id
curl -b cookies.txt -H "x-comlino-tenant: <tenant>" \
  -H 'content-type: application/json' \
  -d '{"code":"demo","name":"Demo"}' \
  http://127.0.0.1:8094/api/workspaces

# 模块 API
curl -b cookies.txt \
  -H "x-comlino-tenant: <tenant>" \
  -H "x-comlino-workspace: <workspace>" \
  http://127.0.0.1:8094/api/modules/example.workspace.demo/notes
```

左侧菜单「工作空间笔记」打开模块页面。页面中的图片地址形如
`/modules/example.workspace.demo/0.1.0/logo.svg`，由模块资源 mount 提供。
开发模式下 `/modules` 已列为框架保留前缀，不会被 Vite middleware 的 SPA
fallback 抢走。

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-workspace` | 同 |
| `server.port` | 8094 | 8094 |
| `database.driver` | sqlite | mysql |
| `security.authKeyRef` | `PORTAL_AUTH_KEY` | 同 |
| `web.clientRoot` | `./dist/web` | 同 |
| `web.modules` | `@comlino/ui-console`、`@comlino/ui-portal` | 同 |

`pnpm start` 使用 prod 配置和 `dist/server/main.js`，需要可用的 MySQL。仅验证
本地静态产物时，可以用 dev profile 直接运行构建后的服务端：

```bash
pnpm build
cd apps/portal
COMLINO_PROFILE=dev node --env-file-if-exists=../../.env dist/server/main.js
```

## 测试与检查

```bash
pnpm test        # demo service tests + app startup test
pnpm typecheck   # demo server + app web/server/test
pnpm check       # 架构检查
```

## 启动初始化

`bootstrapPortal(..., { tenantMode: 'single', tenant: exampleTenant })`。没有
`apps/portal/config/bootstrap` 文件时跳过；用户 provision 到固定 Tenant，角色在该
Tenant 内创建/绑定。

## 认证与 scope 流程

```text
POST /api/auth/register    -> 首个用户自动创建/加入固定 Tenant
POST /api/auth/login
GET  /api/tenants
x-comlino-tenant: <tenant id>
POST /api/workspaces
GET  /api/workspaces
x-comlino-workspace: <workspace id>
GET  /api/modules/example.workspace.demo/notes
```

`/api/workspaces/:id/projects` 未注册（project capability 关闭）。
