# 个人 Portal 示例

一个标准的 Comlino 服务工程：单个应用 + 可安装模块，开发与生产都是一个进程一个端口。

## 工程结构

```text
personal-portal/
├── package.json                 # 工作区脚本（setup / dev / build）
├── pnpm-workspace.yaml          # apps/* + modules/*
├── config/                      # 扩展期望状态与锁（入库）
├── extensions/                  # 已安装制品（机器本地，gitignore）
├── apps/
│   └── portal/                  # 应用本身（一个 package.json，一套依赖）
│       ├── config/              # application.{dev,prod}.yaml
│       ├── data/                # SQLite 数据目录（数据库文件不入库）
│       ├── public/              # 静态资源
│       ├── index.html           # Vite 入口
│       ├── vite.config.ts
│       ├── test/                # 应用级测试
│       └── src/
│           ├── server/          # Fastify 进程
│           │   ├── app.ts       # 装配：preset + 扩展 + 静态托管
│           │   ├── dev.ts       # 开发入口（Vite 挂成 middleware）
│           │   ├── main.ts      # 生产入口（托管构建产物）
│           │   └── yaml/        # 页面、布局、sitemap（菜单唯一来源）
│           └── web/             # 浏览器入口
│               ├── main.tsx
│               ├── styles.css
│               └── frontend/    # App / 租户解析 / HTTP adapter
└── modules/
    └── profile/                 # 模块工程：前端 + 后端同一个工程
        ├── module/client.tsx    # Pactor 前端入口（只含浏览器代码）
        ├── pactor.module.json   # 前端打包清单
        ├── extension.yaml       # 扩展清单
        ├── src/server.ts        # 后端组件入口（只做装配）
        ├── src/contributions.ts # 启动期贡献（资源声明）
        ├── src/backend/         # ← 模块的服务端全部代码
        │   ├── api/preferences.ts   # 路由 + 授权策略 + handler
        │   ├── resources.ts         # 资源码定义
        │   └── pages/yaml/          # 模块页面 DSL
        ├── src/frontend/        # 自定义组件与样式
        ├── config/              # 扩展配置 schema 与默认值
        └── migrations/          # 三方言迁移目录
```

## 快速开始

```bash
pnpm install

# 首次必须执行：构建模块并安装它的扩展
#   期望状态（config/）入库，制品（extensions/）是本机的，
#   全新克隆若不执行这一步，启动会报 "example.profile is not installed"
pnpm setup

# 生成密钥写入 .env
cp .env.example .env
#   COMLINO_MASTER_KEY=$(openssl rand -base64 32)
#   PORTAL_AUTH_KEY=$(openssl rand -base64 32)

pnpm dev                    # http://127.0.0.1:8092
```

生产：

```bash
pnpm build                  # 模块 + 前端 + 服务端
pnpm start                  # 8092 同时提供 API 与前端
```

`pnpm start` 使用 `application.prod.yaml`，而 **prod profile 禁止 SQLite**（框架校验会拒绝），
所以生产需要一个 MySQL/PostgreSQL 实例，连接信息全部来自环境变量：

```bash
export DB_HOST=127.0.0.1 DB_NAME=portal DB_USER=portal DB_PASSWORD=***
pnpm start
```

dev 用 SQLite（`apps/portal/data/application.db`），无需任何外部依赖。

测试：

```bash
pnpm --filter @example/personal-portal test
```

## 关键约定

**开发单进程**：`apps/portal/src/server/dev.ts` 把 Vite 挂到 Fastify 的同一个 listener 上，
HMR 复用该端口。生产由 `main.ts` 托管 `dist/web`，SPA fallback 不会吞掉 `/api`。

**菜单唯一来源**：只由 `apps/portal/src/server/yaml/sitemap.yaml` 定义，模块不贡献菜单。
模块页面通过全局 id `<manifest.id>:<pageId>` 在 `menus[].pageId` 中引用。

**授权按租户**：Comlino 以 tenant 为隔离边界。前端在首个请求前解析当前租户并注入
`x-comlino-tenant`；缺失时服务端按 `system` scope 解析，返回空权限集，菜单会被全部过滤。

**模块装配时机**：前端在**构建期**静态 import 模块 client（禁止远程 JS），后端在**运行期**
扫描制品库。两侧不一致时服务端拒绝启动，需重新构建前端。比对依据是构件 digest，不只是
版本：同版本重新打包也会被识别为过期。

**一次交付两种制品**：

| 制品 | 命令 | 安装方式 |
|---|---|---|
| 前端模块 | `pnpm --filter profile-module run pack:client` → tgz | `pnpm add` |
| 后端扩展 | `pnpm --filter profile-module run pack` → zip | `comlino extension install` |

## 业务接口

```text
POST /api/auth/register   -> 自动创建 PERSONAL tenant + profile，并设置会话 cookie
POST /api/auth/login      -> 登录，返回 token 同时设置 comlino_session cookie
GET  /api/auth/me
GET  /api/tenants         -> 只返回当前用户的个人 tenant
GET  /api/tenants/:id/profile
GET  /api/sitemap         -> 聚合 sitemap（按会话裁剪）
GET  /api/pages/:id       -> 页面 DSL（PageResource 信封）
```

`POST /api/tenants` 在 personal 模式返回 404：每个用户的 Tenant 是隔离边界，
不支持手工创建。
