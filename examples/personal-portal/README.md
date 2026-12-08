# 个人 Portal 示例

一个标准的 Comlino 服务工程：前端宿主、后端服务、可安装模块三者分离，生产环境单进程对外。

## 工程结构

```text
personal-portal/
├── apps/web/                 # 前端宿主（Vite + Pactor Runtime）
│   ├── src/main.tsx          # 挂载入口，引入 shell 基线样式
│   ├── src/App.tsx           # SitemapApp + 模块注册表 + 登录区块
│   ├── src/tenant.ts         # 解析当前租户（Comlino 按租户授权）
│   ├── src/http-adapter.ts   # Comlino 响应包裹 + 租户头注入
│   └── vite.config.ts        # comlinoModules() 静态装配 + /api 代理
├── apps/server/              # 后端服务（Comlino + Fastify）
│   ├── src/app.ts            # 应用装配：preset + 扩展 + 静态托管
│   ├── src/yaml/             # 应用页面、布局、sitemap（菜单唯一来源）
│   └── config/               # application.dev.yaml / .prod.yaml
├── modules/profile/          # 业务模块：一次交付，两种制品
│   ├── client.tsx            # 前端入口（Pactor Module）
│   ├── server.tsx            # 后端入口（Comlino 扩展组件）
│   ├── extension.yaml        # 扩展清单
│   └── pactor.module.json    # 前端打包清单
└── config/                   # 扩展期望状态与锁（工作区级）
```

## 快速开始

```bash
cp .env.example .env
# 生成 base64 密钥填入：
#   COMLINO_MASTER_KEY=$(openssl rand -base64 32)
#   PORTAL_AUTH_KEY=$(openssl rand -base64 32)

pnpm install
pnpm build:module        # 构建模块（前端 dist-module + 后端 dist）
pnpm dev                 # 前端 5173，后端 8092，浏览器访问 5173
```

生产单进程：

```bash
pnpm build               # 先 web 再 server
pnpm start               # 8092 同时提供 API 与前端
```

## 关键约定

**菜单唯一来源**：只由 `apps/server/src/yaml/sitemap.yaml` 定义，模块不贡献菜单。
模块页面通过全局 id `<manifest.id>:<pageId>` 在 `menus[].pageId` 中引用。

**授权按租户**：Comlino 以 tenant 为隔离边界。前端在首个请求前解析当前租户并注入
`x-comlino-tenant`；缺失时服务端按 `system` scope 解析，返回空权限集，菜单会被全部过滤。

**模块装配时机**：前端在**构建期**静态 import 模块 client（禁止远程 JS），后端在**运行期**
扫描制品库。两侧不一致时服务端拒绝启动，需重新构建前端。

**一次交付两种制品**：

| 制品 | 命令 | 安装方式 |
|---|---|---|
| 前端模块 | `pnpm pack:module` → tgz | `pnpm add` |
| 后端扩展 | `pnpm pack:extension` → zip | `comlino extension install` |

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
