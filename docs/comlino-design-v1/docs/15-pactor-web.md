# 15 Pactor 全栈、Modules 与服务端 DSL

沿用 Pactor 原生 DSL、Modules、Sitemap、Runtime；不建立第二套 UI 引擎。当前 README 已确认 Next starter 的 `src/server/yaml/pages/*.page.yaml` 和 `sitemap.yaml`，后端提供 bootstrap 与 pages/{id}，客户端 `createPactorApplication({appId, api:{baseURL:'/api/runtime'}})`。具体版本的 Module Pack descriptor、资源加载和响应 schema 必须从锁定 starter 源码提取契约测试；本文件不伪造未核对字段。

## 目录
```text
apps/portal/
  src/server/main.ts
  src/server/yaml/{sitemap.yaml,pages/,layouts/,fragments/}
  src/web/{main.tsx,components/,extensions/,styles/}
  index.html vite.config.ts config/ package.json
```
应用本地 DSL、公共 UI npm 包的 YAML、第三方 Pactor Modules 均由 Web 服务端 Resource Loader 加载。前端只包含 Pactor Runtime、主题、React 自定义组件及 Actions，不 import 业务 YAML。包内 `yaml/` 是服务器资源，不公开静态目录。公共模块按 ui-admin/ui-portal/ui-shared 组合发布；后端通过 Pactor 原生模块机制发现资源，前端使用原生 Module client registration。只含 DSL 的 Module 不需要重新编译浏览器 JS；新增自定义客户端 JS 首版由构建阶段静态导入（生成 module import list），不执行远程任意 JS。React/Pactor 版本统一，避免重复 Runtime。

## 页面及菜单职责
Page 是 DSL，Resource 是授权操作，Menu 是导航入口，Role 是资源授予集合。sitemap 默认导航与 route/page 映射，数据库保存可编辑菜单名称/顺序/分组/启停/选择已有页面及资源；默认同步幂等、保留自定义。页面资源 ID/路径唯一，冲突失败；显式应用覆盖只允许兼容页面资源，不降低原页面权限。菜单不是资源权限定义，不为普通用户提供手工新增资源功能。

```mermaid
sequenceDiagram
  participant B as Pactor browser
  participant S as Comlino web adapter
  participant I as IAM / Scope
  participant N as Navigation
  participant R as Resource loader
  B->>S: GET /api/runtime/bootstrap
  S->>I: Resolve identity and scope
  S->>N: Load defaults + overrides; filter by effective policy
  N-->>S: Visible menu tree
  S-->>B: Native Pactor bootstrap
  B->>S: GET /api/runtime/pages/{id}
  S->>I: Authorize page independently
  S->>R: Resolve validated page and fragments
  R-->>B: Native page DSL
  B->>S: Business API
  S->>I: Resource and row scope authorization
```
Bootstrap 返回 app/user/permissions/menus/layout 等 Pactor 原生契约；匿名登录入口及静态资源显式 public。菜单按 realm、scope、资源、模块、状态、feature policy 过滤，移除空分组，外链白名单；不能通过换菜单资源解除页面固有授权。页面接口直接访问同样鉴权；按钮显隐仅 UX，API 和数据层独立校验。页面授权注册由扩展贡献（不依赖修改 Pactor DSL 字段）；布局片段需检查其访问边界。缓存公共编译资源可按 digest；个性化 bootstrap/页面响应不得跨身份复用，Cache-Control private/no-store 或正确 vary；scope/权限变更主动失效。

## App 与 Package 的页面边界
- `apps/<realm>/src/server/yaml/` 放 shell 页面（home）、布局和菜单。
- 登录页可以由应用自己声明，也可以直接用公共 UI 包提供的版本：`@comlino/ui-admin`
  提供 `comlino.admin.login`（`Login` block 分栏形态），应用只需在 `sitemap.yaml`
  用菜单项引用并把 `path` 指到 `/login`。两种方式**只能选一种**——sitemap 按 id 和
  path 去重，重复声明会让加载器启动失败。
- 业务页面放在 Pactor Module 包内：`packages/<domain>-portal` / `-admin`，通过
  extension `frontend.modules` 安装。
- 菜单仍由 app `sitemap.yaml` 唯一提供；Pactor 路由解析依赖菜单，因此没有菜单项的
  模块页面不能通过直接 URL 访问。安装模块后必须在 app sitemap 增加 `pageId` 引用。
- 模块页面 id 为 `<pactor-module-id>:<pageId>`；app 页面保持普通 id。
- 自定义 React 组件必须显式 `import React from 'react'`（当前 Pactor 构建使用 classic
  JSX transform）；组件内不要 import `@comlino/*` 或 Node API。
- 模块 client `messages` 应为所有声明文案同时提供 zh-CN / en-US；页面 DSL 的 `title`
  目前是字面量，若要完整 UI 国际化需增加 app 级语言切换与标题 key 方案。

## 单服务运行
开发 Vite middleware mode 挂入同一 Fastify HTTP server，HMR websocket 共享端口，限制 dev host。需要验证 Fastify middleware 插件、raw HTTP 与 upgrade handler 正确顺序，不另启动监听。生产 Vite 构建 `public/`，Fastify static 仅公开该目录；`server/yaml/`、config、modules 私有产物不能静态访问。SPA fallback 仅 GET/HEAD HTML 导航且非 `/api`, `/ws`, `/assets`, `/docs`, `/health`，未知 API 或资产 404 不返回 HTML。静态 hash assets immutable，index no-cache；资源路由防目录穿越。每个 app 一个端口，无 Next.js Server/Nginx 必需。

## Next.js 迁移
1. 盘点 Next route handlers、Server Actions、session、YAML loader、module discovery、SSR/RSC、图像优化；按锁定版本建立 bootstrap/pages fixtures。
2. 框架无关 Pactor 资源解析仍归 Pactor，Comlino 只做 Fastify、认证、权限、导航、资源适配；Next API/Actions 迁移到 ctx.api 声明。
3. 用同一 runtime SPA、复用 Pactor UI 组件；SSR/RSC 不等同替换，由需求选择可选渲染策略，首版不要求 SSR。
4. 逐项比对响应、路由、权限、模块资源及 locale；Vite 构建只含客户端。

验收：同端口 HMR/WS、静态资产、深链接、未知 API 404、DSL 私有、直接页越权、模块页面由应用 sitemap 菜单引用后出现/应用移除后消失、权限撤销后缓存失效、Next fixtures 兼容；新增 DSL-only 不改客户端源码，含 JS 的扩展构建自动生成 imports。
