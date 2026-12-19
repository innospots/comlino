# Project 示例

单 Tenant + Workspace + Project 场景。`profile: 'single'`，
`capabilities.project = true`。

这个示例不只演示 DSL 页面：`packages/demo` 是一个完整的项目级全栈扩展包，包含
项目 scope 的领域实体、Repository、Service、HTTP Endpoint、数据库迁移、Pactor
页面、自定义 React 组件、自定义样式和自定义图片，并会被打成可安装的 `.tgz`。

## 目录

```text
examples/project-portal/
├── apps/portal/
│   ├── index.html
│   ├── vite.config.ts                    # Pactor SPA 构建，读取扩展模块
│   ├── config/application.{dev,prod}.yaml
│   ├── src/server/app.ts                 # createProjectPortalApp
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
│   ├── src/server/task/                  # 业务功能：task
│   │   ├── domain/{constants,entity,model,request,status,vo}/ # 常量、实体、模型、请求、状态码、VO 分文件
│   │   ├── repository/
│   │   ├── service/
│   │   └── endpoint/                     # 一个 endpoint 一个文件
│   ├── src/client/task/                  # 组件 / props / CSS / messages
│   ├── src/pages/task/overview.page.yaml # 使用自定义组件和图片
│   └── test/service.test.ts
├── config/extensions.portal.yaml + lock
├── data/ extensions/
└── package.json
```

固定 Tenant：`demo-project-team`（TEAM）。

## 全栈模块

| 层 | 内容 | 位置 |
|---|---|---|
| 领域实体 | `ProjectTaskEntity extends ProjectEntity` | `src/server/task/domain/entity/project-task.entity.ts` |
| 数据访问 | `ProjectRepository`，资源 `example.project.demo.task:manage` | `src/server/task/repository/project-task.repository.ts` |
| 领域服务 | 列表 / 创建 / 输出视图转换 | `src/server/task/service/project-task.service.ts` |
| 模块 API | `GET/POST /api/modules/example.project.demo/tasks`，scope `project` | `src/server/task/endpoint/{list-tasks,create-task}.endpoint.ts` |
| 数据库 | `demo_project_task`，含 tenant/workspace/project 列 | `migrations/` |
| 前端 | `ProjectTaskBoard` React 组件 + 独立 CSS | `src/client/task/` |
| 图片 | `public/logo.svg`，构建后由 Pactor 写入模块资源路径 | `public/` |

页面访问需要 project resource 权限。首次注册的用户会成为固定 Tenant 的 owner，
自动获得当前已安装扩展声明的 project 资源；service 代码会自动写入
`tenantId` / `workspaceId` / `projectId`。

## 构建、打包、安装

```bash
cd examples/project-portal

pnpm build        # demo server + Pactor module + pack tgz + install + app SPA/server
pnpm setup        # 同 build
pnpm dev          # http://127.0.0.1:8105
```

`pnpm build` 的执行顺序：

1. `packages/demo`：`tsc` 编译后端，`pactor module build` 编译页面/组件，产出
   `packages/demo/dist/example.project.demo-0.1.0.tgz`。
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
2. 打开 `http://127.0.0.1:8105`，首次使用在 `/login` 页注册新账号
   （例如 `projdemo` / `<strong-password>`）。
3. 使用 API 创建 workspace 和 project；shell 会依次解析 ACTIVE
   tenant → workspace → project，每一步调用 `POST /api/auth/scope` 更新服务端
   session 数据域并返回 cookie 镜像。之后模块请求不需要任何 scope header。

```bash
# 0) 登录，把两个 cookie 存进 curl 的 cookie jar
curl -s -c cookies.txt -H 'content-type: application/json' \
  -d '{"username":"<user>","password":"<password>"}' \
  http://127.0.0.1:8105/api/auth/login

CSRF=$(awk '$6=="comlino_csrf"{print $7}' cookies.txt)

# 1) 选中 tenant
curl -s -b cookies.txt -c cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"tenantId":"<tenant>"}' \
  http://127.0.0.1:8105/api/auth/scope

# 2) 创建 workspace，再选中它（project 必须挂在已选中的 workspace 下）
curl -s -b cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"code":"demo","name":"Demo"}' \
  http://127.0.0.1:8105/api/workspaces

curl -s -b cookies.txt -c cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"tenantId":"<tenant>","workspaceId":"<workspace>"}' \
  http://127.0.0.1:8105/api/auth/scope

# 3) 创建 project，然后收窄到 project scope
curl -s -b cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"code":"apollo","name":"Apollo"}' \
  http://127.0.0.1:8105/api/workspaces/<workspace>/projects

curl -s -b cookies.txt -c cookies.txt \
  -H "x-comlino-csrf: $CSRF" -H 'content-type: application/json' \
  -d '{"tenantId":"<tenant>","workspaceId":"<workspace>","projectId":"<project>"}' \
  http://127.0.0.1:8105/api/auth/scope

# 4) 模块 API（数据域来自服务端 session，cookie 为镜像）
curl -s -b cookies.txt http://127.0.0.1:8105/api/modules/example.project.demo/tasks
```

数据域保存在服务端 session，cookie（`comlino_tenant`/`comlino_workspace`/`comlino_project`）
只是显示镜像：刷新与链接自动沿用同一 session 数据域，URL query 参数被忽略，手改 cookie
不会改变数据域。脚本化调用仍可用 `x-comlino-tenant` 等 header（默认
`security.scopeHeaders: any`；设为 `service-only` 时仅 service/system 身份生效）。

左侧菜单「项目任务」打开模块页面。页面中的图片地址形如
`/modules/example.project.demo/0.1.0/logo.svg`，由模块资源 mount 提供。
开发模式下 `/modules` 是框架保留前缀，不会被 Vite middleware 的 SPA fallback
抢走。

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-project` | 同 |
| `server.port` | 8105 | 8105 |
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
POST /api/auth/register            -> 首个用户自动创建固定 Tenant
POST /api/auth/login               -> Set-Cookie: comlino_session, comlino_csrf
GET  /api/tenants
POST /api/auth/scope {tenantId}    -> Set-Cookie: comlino_tenant
POST /api/workspaces
GET  /api/workspaces
POST /api/auth/scope {tenantId, workspaceId}
                                   -> Set-Cookie: comlino_workspace
POST /api/workspaces/:id/projects
GET  /api/workspaces/:id/projects
POST /api/auth/scope {tenantId, workspaceId, projectId}
                                   -> Set-Cookie: comlino_project
GET  /api/modules/example.project.demo/tasks   -> 由服务端 session 数据域定位 scope
```

`POST /api/auth/scope` 每一步都经 `ScopeAccessHandler` 校验：membership → workspace
属于该 tenant → project 属于该 workspace，成功后写入 session 数据域并返回 cookie 镜像。
cookie/header 只表达选择，不构成授权；改 cookie 指向别人的租户不会改变 session 数据域。
Portal 未选择数据域时为 `none`（fail closed），需要数据域的模块路由声明了 `dataScope`。

project capability 需要 workspace；创建时服务端校验 workspace 属于当前 Tenant 且
ACTIVE。
