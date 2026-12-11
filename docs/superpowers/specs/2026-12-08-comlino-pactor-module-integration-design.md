# Comlino × Pactor 模块化前端集成设计（S1 参考实现）

> 历史设计记录：本文中的路径、端点和示例可能已被当前实现取代。
> 当前行为以源码、测试、根 README、AGENTS 与 skills 为准。

日期：2026-12-08
范围：`examples/personal-portal` 一条完整链路（结构 + 单进程 + 模块打包 + 跨工程引用）
状态：**已被 `2026-12-09-admin-portal-modular-design.md` 取代**

> 后续演进：示例已重命名为 `examples/admin-portal`，并扩展为 admin + portal
> 双 realm。本文中出现的 `examples/personal-portal` 路径仅保留为历史记录。

## 1. 目标

一个使用 Comlino 的标准服务工程，同时满足：

1. **单进程单端口**：前端构建产物由后端进程直接托管，不另起 Node 服务。
2. **前端模块化**：前端按 Pactor Module 打包（`dist-module/` → tgz / npm），可被其他工程引用。
3. **后端模块化**：后端按 Comlino Extension 打包（`extension.yaml` + `dist/`），可被其他工程安装。
4. **一次交付、两种制品**：同一个模块工程同时产出前端与后端能力，被引用时一并生效。
5. **模块化 UI 集成**：当前工程有一个统一前端入口工程，静态集成所有已安装前端模块。
6. **菜单单一真相**：`sitemap.yaml` 是菜单唯一来源，由应用端定义；模块只贡献页面，不贡献菜单。

非目标（本轮不做）：其余 4 个示例改造、`templates/standard-app` 模板、`comlino create` 生成该结构、
npm 仓库发布（只验证本地 tgz 引用）、服务端 i18n 本地化下发。

## 2. 关键约束（已核实）

| 约束 | 来源 | 影响 |
|---|---|---|
| 禁止远程 JS | `schemas/config/extension.schema.json` `frontend.modules`、`packages/extensions/src/manifest/index.ts` `REMOTE_JS` | 模块 client 必须**构建期静态 import**，不能运行期 `import(url)` |
| 不可变制品 + 部署期 apply + 重启 | `docs/04-extension-package.md` | 客户端重建不能在 apply 内同步执行 |
| Pactor 客户端 `SitemapApp` 需要聚合 `SitemapResource` 与 `PageResource` 信封 | `@pactor-app/app` `sitemap/{fetch,loader,types}.ts` | 现有 `/api/runtime/*` 形状不兼容，必须收敛 |
| `@pactor-app/shell` 不复用 | 决策 | 布局/菜单/注册用 `@pactor-app/ui` + 自研 |
| Module Pack V1 产物结构固定 | `@pactor-app/module-pack` `emit-manifest.ts` | `packages/web` loader 按此解析 |

已核实但**当前断链**的三处（本设计必须补）：

1. 扩展 `manifest.frontend.modules` 只做校验，`packages/web` 从不读 `snapshot.modules` —— 装扩展不会带来前端模块。
2. `plan` 产出 `REBUILD_CLIENT`，但 `lifecycle.apply()` 只处理 `INSTALL/UPGRADE/REPLACE/ENABLE`，其余 `continue`。
3. 没有客户端构建入口：`packages/web/src/vite/index.ts` 只有裸 `createViteDevMiddleware`；`docs/IMPLEMENTATION.md` 第 6 条「生成 Module imports」为空。

## 3. 工程结构

### 3.1 根 workspace 边界

`examples/personal-portal` 变为独立工程（自带 `pnpm-workspace.yaml` + lockfile），
从根 workspace 中排除，其余示例保持现状不受影响：

```yaml
# 根 pnpm-workspace.yaml（已验证 pnpm 11 支持否定模式）
packages:
  - packages/*
  - examples/*
  - '!examples/personal-portal'
```

根 `tsconfig.json` 用 **`exclude`** 排除示例（`include` 不支持 `!` + `**`，tsc 报 TS5010）：

```json
{
  "include": ["packages/*/src/**/*.ts", "examples/**/*.ts", "packages/*/test/**/*.ts", "tests/**/*.ts", "vitest.config.ts"],
  "exclude": ["node_modules", "dist", "**/dist", "examples/personal-portal"]
}
```

`vitest.config.ts` 的 `include` 同理收窄，避免拾取示例内测试。

**示例如何依赖框架源码**：脱离根 workspace 后不能用 `workspace:*`，改用 pnpm 的 `link:` 协议指向本仓库源码
（与 `starters/apps-shell-starter` 一致）：

```json
{
  "dependencies": {
    "@comlino/web": "link:../../../../packages/web",
    "@comlino/portal": "link:../../../../packages/portal",
    "@comlino/core": "link:../../../../packages/core",
    "@comlino/ui-modules": "link:../../../../packages/ui-modules"
  }
}
```

代价：改框架代码后需在根目录 `pnpm build`（`link:` 指向 `dist/`）。README 必须写明这个顺序。
这是「真实用户工程」与「框架源码演进」之间的必要折衷；正式用户工程会用已发布版本号。

### 3.2 示例工程

```text
examples/personal-portal/
├── package.json                 # private；聚合 dev / build / pack 脚本
├── pnpm-workspace.yaml          # apps/*, modules/*
├── pnpm-lock.yaml               # 独立锁文件
├── .env.example
├── README.md                    # 外部用户视角
├── apps/portal/                 # ← 统一前端入口工程（含后端）
│   ├── package.json
│   ├── index.html
│   ├── vite.config.ts           # comlinoModules() 插件
│   ├── tsconfig.json
│   ├── public/
│   ├── config/{application.dev.yaml,application.prod.yaml}
│   ├── src/server/main.ts       # 唯一进程
│   ├── src/server/yaml/
│   │   ├── sitemap.yaml         # ★ 菜单唯一来源
│   │   ├── pages/{home.page.yaml,login.page.yaml}
│   │   └── layouts/admin.layout.yaml
│   └── src/web/
│       ├── main.tsx             # SitemapApp 挂载
│       └── App.tsx              # virtual:comlino-modules 注入
└── modules/profile/             # ← 一次交付、两种制品
    ├── package.json             # exports: ./manifest ./client ./styles.css ./server；files: dist-module dist
    ├── pactor.module.json       # 前端打包契约
    ├── extension.yaml           # 后端扩展契约
    ├── tsconfig.json
    ├── module/{client.ts,server.ts}
    ├── src/backend/api/*.ts
    ├── src/backend/pages/yaml/{sitemap.yaml,profile/*.yaml}
    ├── src/frontend/**          # 自定义 Pactor 组件
    ├── migrations/{sqlite,mysql,postgresql}/
    ├── dist-module/             # pactor module pack 产物（gitignore）
    └── dist/                    # 扩展组件产物（gitignore）
```

### 3.3 模块的两种制品

一个源工程，两条独立安装路径：

| 路径 | 命令 | 产物 | 被谁消费 |
|---|---|---|---|
| 前端 | `pactor module pack --no-bump` | `dist-module/` + `<name>-<ver>.tgz` | `apps/portal` 的 `dependencies`（`workspace:*` 或 `file:`/npm 版本） |
| 后端 | `comlino extension pack ./modules/profile` | `<id>-<ver>.zip` | `comlino extension install` → 不可变制品库 |

`extension.yaml` 的 `frontend.modules[].package` 指向**自身包名**，声明"这个扩展带一个前端模块"。
这样两条路径语义对齐，但物理上独立安装（前端靠包管理器，后端靠扩展库），符合各自的安全模型。

## 4. 前端产物解析（`dist-module/`）

### 4.1 契约

以 `@pactor-app/module-pack` 实际产物为准：

```text
dist-module/
├── manifest.json        # Manifest V1：id/version/basePath/sitemap/dslRoot/assetsRoot/clientEntry/styles/serverEntry/apiPrefixes
├── dsl/
│   ├── sitemap.yaml     # 模块 pages（menus 被忽略，见 §5.2）+ layouts
│   └── <pageId>.yaml    # 页面 DSL
├── client/
│   ├── index.js         # ESM，具名导出 extensions；react/pactor 为 external
│   └── index.css
├── assets/**            # public 复制（含 i18n/），sha256 清单在 module-assets.json
└── server/index.mjs     # 可选
```

模块 `package.json` 必须导出：

```json
{
  "exports": {
    "./manifest": "./dist-module/manifest.json",
    "./client": "./dist-module/client/index.js",
    "./styles.css": "./dist-module/client/index.css",
    "./server": "./dist-module/server/index.mjs"
  }
}
```

### 4.2 `packages/web` 解析实现

新增 `packages/web/src/pactor/module-pack.ts`：

```ts
export interface PackedModule {
  id: string
  version: string
  basePath: string
  manifest: ModuleManifestV1
  root: string            // 包根（node_modules/<pkg>）
  dslRoot: string         // <root>/dist-module/dsl
  assetsRoot: string      // <root>/dist-module/assets
}

export async function readPackedModule(packageRoot: string): Promise<PackedModule>
```

规则：

- 读 `<root>/dist-module/manifest.json`，校验 `schemaVersion === '1'`。
- **优先 Manifest Pack**；不存在 `dist-module/` 时回退现有行为（扫描 `<pkg>/yaml`、`<pkg>/module/yaml`），
  保持 `packages/ui-*` 这些纯 YAML 包继续可用。
- 路径安全：`dslRoot`/`assetsRoot`/`clientEntry`/`styles` 必须是包内相对路径，拒绝 `..`、绝对路径、符号链接
  （复用 loader 现有 `assertInside` / symlink 检查）。
- 页面 id：全局化为 `<manifest.id>:<pageId>`；对外 path = `basePath + page.path`
  （`page.path === '/'` 时取 `basePath`，避免出现 `//`）。
- 页面 `access` 缺失即默认登录；模块 `pactor.module.json` 的 `access.default: 'public'` 只影响打包期，不改变运行期语义。

### 4.3 静态资源

`assetsRoot` 挂到 `/modules/<manifest.id>/<manifest.version>/**`，由 `httpComponent` 的 static 或 loader 提供只读映射。
只允许 GET/HEAD，防目录穿越。i18n 下发放到 S1 之后再接。

### 4.4 两种安装路径的一致性校验

前端模块靠包管理器装（`node_modules`），后端扩展靠制品库装（`extensions/`），两者独立。
`extension.yaml` 的 `frontend.modules[].package` 是对"本扩展附带哪个前端模块包"的**声明**，
用来在构建期做一致性校验：

| 情况 | 处理 |
|---|---|
| 扩展声明了 `frontend.modules` 但对应包未安装 | `comlino build` / `check` **失败**，提示 `pnpm add <package>` |
| 包已安装但扩展未声明 | `comlino build` **警告**（模块会被打进 bundle，但不受扩展生命周期管理） |
| 包的 `manifest.id` 与声明 id 不一致 | **失败**（id 是页面前缀与资源路径的唯一键） |
| 扩展 `targets` 不含当前 target | 该模块不参与本次构建 |

校验只在构建期，运行期不再重复（构建产物已固化）。

### 4.5 实现中确认的三个契约事实

1. **模块 id 允许不带点。** 上游 Pactor 真实模块 id 是 `pactor-app-general-app`、`data-analysis`，
   而 comlino 的 `frontend.modules[].id` 原本要求反向域名（必须带点），会把真实模块拒之门外。
   已放宽为 `^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$`（扩展自身的 `id` 仍要求反向域名）。
   同步修改：`schemas/config/extension.schema.json`、`packages/extensions/src/manifest/extension.schema.ts`、
   `packages/core/src/runtime/contributions.ts` 的 `MODULE_ID`。

2. **纯前端扩展没有 `backend.contributions`。** 原实现只在存在 `backend.contributions` 时才产生
   `ContributionSource`，导致 UI-only 扩展的 `frontend.modules` 永远进不了 snapshot。
   `loadDeployment` 现在为声明了 `frontend.modules` 的制品**合成一个纯声明源**
   （`componentId: 'frontend'`），UI-only 扩展无需写空 `contributions.js`；
   有后端入口的扩展也不必在 `contributions.js` 里重复声明自己的 manifest。

3. **`manifest.sitemap` 相对 `dist-module/`，不是相对 `dslRoot`。** 描述符里写作 `dsl/sitemap.yaml`，
   所以拼路径要用 `moduleRoot + manifest.sitemap`。同理，模块 sitemap 未列出的页面
   需要按 `<basePath>/<pageId>` 派生路由，否则"只发 DSL、不维护路由表"的模块会丢页面。

4. **框架缺陷（顺带修复）**：某个组件 `apply` 抛错后，依赖它提供服务的组件永久等待，
   `ComlinoApplication.start()` 永不 reject（实测挂起 30s 直到测试超时）。
   现在 `start()` 用 `Promise.race` 把组件就绪与首个失败竞争，失败即 fail closed。
   回归测试在 `packages/core/test/runtime.test.ts`。


## 5. 服务端聚合端点

### 5.1 路径收敛

删除（BREAKING）：

- `GET /api/runtime/bootstrap`
- `GET /api/runtime/sitemap`
- `GET /api/runtime/pages/:id`
- `GET /api/runtime/modules`

新增（Pactor 原生约定，即 `SitemapApp` 默认值）：

| 路由 | access | 响应 |
|---|---|---|
| `GET /api/sitemap` | public（内部按请求裁剪） | `SitemapResource` |
| `GET /api/pages/:id` | public（页级独立授权） | `PageResource` 信封 |
| `GET /api/fragments/:id` | public（片段授权同页级） | `FragmentResource` 信封 |

`/api/pages/:id` 的 id 含 `:`（`<moduleId>:<pageId>`）。已实测 Fastify 5 的 `:id` 参数可正常匹配含 `:` 的值
（`GET /api/pages/pactor-app-profile:overview` → `params.id === 'pactor-app-profile:overview'`），
`SitemapApp` 默认 `pageEndpoint` 也不编码，无需额外处理。

### 5.2 `GET /api/sitemap` 聚合

```ts
interface SitemapResponse {
  id: string                    // applicationId
  resourceType: 'sitemap'
  version: number               // 装配版本（见 §8 指纹）
  dslVersion: '1.0'
  app: { name: string }
  layout: string                // 默认布局名
  auth: { loginPath: string }   // 缺省 /login
  layouts: Record<string, LayoutDsl>
  pages: Array<{ id: string; path: string; title: string; version: number }>
  menus: SitemapMenuItem[]
  user?: { id: string; username?: string; name?: string }
  permissions?: string[]
}
```

| 字段 | 来源 |
|---|---|
| `pages[]` | 应用 loader（`src/server/yaml`）+ 各模块 `dist-module/dsl`；按页面 access 判定可见性；**不内联 DSL**（一律懒加载） |
| `menus[]` | **仅**应用 `src/server/yaml/sitemap.yaml` 的 `menus`；模块 sitemap 的 `menus` 忽略（打包期也 strip） |
| `layouts` | 应用 `yaml/layouts/*.layout.yaml`；模块 layouts 不参与（布局由应用统一提供） |
| `user` / `permissions` | `context.principal` + IAM `effectiveResourceCodes` |
| `app` / `layout` / `auth` | 应用配置 + sitemap 顶层字段 |

菜单过滤规则（与 Pactor `canSeePage` / `filterVisibleMenus` 语义等价，在 comlino 内实现，不引入 shell）：

- 条目声明 `resource` → 需登录且 `permissions` 命中；
- 条目声明 `pageId` → 跟随目标页面的可见性（页面不存在视为不可见）；
- `group` → 子项全部被过滤则整组移除；
- 其余无 `resource` 无 `pageId` → 仅登录后可见。

`pages[]` 与 `menus[]` 的过滤**互相独立**：菜单隐藏不等于页面禁止访问，`/api/pages/:id` 仍独立授权。

### 5.2.1 loader 必须解析 `menus`（现状缺口）

当前 `PactorResourceLoader.loadSitemapFile()` 只读 `pages` / `entries`，`menus` 字段被丢弃
（`packages/web/src/pactor/loader.ts`）。本设计必须扩展：

- `SitemapEntry` 拆成 `PageEntry`（现有）与 `MenuEntry`；`MenuEntry` 字段对齐
  `@pactor-app/router` 的 `MenuItem`，保证前端零转换即可喂给 `MenuRegistry`：

```ts
interface MenuEntry {
  id: string
  type: 'group' | 'page' | 'link'
  title: string
  icon?: string
  order?: number          // 对应 sitemap 里的 sortOrder
  path?: string
  pageId?: string
  resource?: string       // comlino 扩展：资源码（Pactor 侧是 permission）
  hidden?: boolean
  activeMenu?: string
  external?: boolean
  children?: MenuEntry[]
}
```

- `loadSitemapFile()` 同时解析 `record.menus`，按 id 唯一、children 递归展开，深度上限复用现有校验；
- `menus` 中 `pageId` 使用**全局页面 id**（`<moduleId>:<pageId>`；应用自有页面为纯 `pageId`），
  校验时允许指向尚未加载的模块页面（模块在 loader 之后注册），但 `/api/sitemap` 输出时必须已存在，否则剔除并记 warn。
- 模块 `dist-module/dsl/sitemap.yaml` 的 `menus` **不解析**（应用端唯一真相）。

### 5.3 页面 id 命名空间

| 来源 | 页面 id | 对外 path |
|---|---|---|
| 应用 `src/server/yaml/pages/*.page.yaml` | 保持文件中 `page.id` 原样（如 `example-personal-home`） | `sitemap.yaml` 的 `pages[].path`，缺省 `/<page.id>` |
| 模块 `dist-module/dsl/<id>.yaml` | `<manifest.id>:<pageId>`（如 `pactor-app-profile:overview`） | `manifest.basePath + page.path` |
| `packages/ui-*`（纯 YAML 包） | 保持原 id（如 `comlino.portal.profile`） | 同应用规则 |

菜单 `pageId` 必须写全局 id（模块页要带 `moduleId:` 前缀），与 `/api/pages/:id` 的入参一致。

`packages/ui-admin|ui-portal|ui-shared` 现有产物是 `yaml/pages` + 一个标记用的 `module/package.json`，
不是 Manifest V1 Pack。它们继续走 §4.2 的回退分支（扫描 `yaml/`、`module/yaml/`），S1 不改造。

### 5.4 配置扩展

`config.web` 增加可选项（schema `additionalProperties: false`，需同步改 `application.schema.ts`）：

```yaml
web:
  enabled: true
  mode: development
  resourceRoot: ./src/server/yaml
  publicRoot: ./public
  hmr: true
  modules: ['@comlino/ui-shared', '@comlino/ui-portal']
  # 新增
  clientRoot: ./dist/web          # 前端构建产物（生产 static / SPA fallback）
  moduleAssetsPath: /modules      # 模块静态资源挂载前缀
  loginPath: /login
  defaultLayout: admin
```

## 6. 前端入口工程（`apps/portal`）

### 6.1 挂载

```tsx
// src/web/main.tsx
import '@pactor-app/ui/styles.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)
```

```tsx
// src/web/App.tsx
import { SitemapApp } from 'pactor-app'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'

const { components, actions, messages } = mergeModuleExtensions(moduleExtensions)

export function App() {
  return (
    <SitemapApp
      sources={['/api/sitemap']}
      locale="zh-CN"
      components={components}
      actions={actions}
      messages={messages}
    />
  )
}
```

模块样式由虚拟模块的 side-effect import 自动注入，`App.tsx` 无需处理。
**不使用 `@pactor-app/shell`**：其 client barrel 硬依赖 `next/navigation`、`next/link`，装 shell 还会引入 `next >= 15` peer。

### 6.2 `virtual:comlino-modules`

由 `@comlino/ui-modules` 的 Vite 插件生成，内容等价于：

```ts
import 'profile/styles.css'                       // side-effect，CSS 无 default export
import { extensions as ext_0 } from 'profile/client'

export const moduleExtensions = { 'pactor-app-profile': ext_0 }
```

样式用 **side-effect import** 注入；模块包未导出 `./styles.css`（或 `manifest.styles` 为空）时跳过该行。
因此 `App.tsx` 只需 `import { moduleExtensions } from 'virtual:comlino-modules'`，不需要 `moduleStyles`。

模块清单来源（两者合并、去重、按 id 排序保证确定性）：

1. `config.web.modules` 中的包名（应用显式声明的）；
2. 已安装扩展制品 `manifest.frontend.modules[]` 里 `targets` 含当前 target 的 `package` 引用。

解析每个包名的 `exports['./client']` 与 `exports['./manifest']`；缺失 `./client` 视为纯 DSL 模块（跳过，仅页面生效）。
模块 id 以 `manifest.id` 为准（不是包名），与 §4.2 的页面 id 前缀一致。

**只在构建期工作**：不做运行期动态 import，不生成任何远程 URL。

## 7. 单进程单端口

### 7.1 生产

`httpComponent({ static: { root: <clientRoot>, spa: true } })` —— 已实现，SPA fallback 已排除 `/api`、`/health`、`/assets`、`/docs`、`/ws`。

### 7.2 开发

`HttpServerOptions` 新增 `middleware?: Array<(req, res, next) => void>`：

- 依赖 `@fastify/middie@^9`（fastify 5 对应 `fastify-plugin@^6`；v8 是 fastify 4 时代产物，不可用），**按需动态 import**，未配置 `middleware` 时不加载；
- 在 `prepareInternal()` 中于注册路由**之前** `await this.app.register(middie)` 并 `this.app.use(...)` 挂载；
- Vite HMR 需要 upgrade，`listen()` 后把 `this.app.server` 交给 Vite 的 `hmr.server`；
- dev host 固定 loopback。

`createViteDevMiddleware` 改为返回 `{ middleware, close, httpServer }`，由组件在 listen 后接 HMR。

## 8. 客户端重建与指纹门禁（R1）

### 8.1 指纹

`apps/portal/dist/web/module-manifest.json`（构建产物）：

```json
{
  "builtAt": "2026-12-08T08:00:00.000Z",
  "target": "portal",
  "modules": [{ "id": "pactor-app-profile", "version": "0.1.0", "digest": "sha256:..." }],
  "fingerprint": "sha256:..."
}
```

`fingerprint` = 对 `modules[]`（按 id 排序）+ 框架版本 + 前端契约版本计算 SHA-256。

### 8.2 门禁

应用启动时（`webComponent.apply`）：

1. 计算当前已安装前端模块集合的期望指纹；
2. 读 `clientRoot/module-manifest.json`；
3. 不一致 → **拒绝启动**，错误信息指出差异模块与修复命令：
   `Client bundle is stale (installed: pactor-app-profile@0.1.0, built: pactor-app-profile@0.0.9); run "comlino build --target portal"`。

理由：与既有 `loadDeployment({ verifyLock: true })` 的 fail-closed 风格一致；静默启动会表现为「装了但页面看不见」，最难排查。

### 8.3 `REBUILD_CLIENT`

`lifecycle.apply()` 处理 `REBUILD_CLIENT` 时**不执行构建**，只：

- 在锁文件写入 `clientRevision`（指纹期望值）；
- 输出 action 日志「需执行 `comlino build --target portal` 后重启」。

不改变「apply 不构建」的边界。

## 9. 新增包：`@comlino/ui-modules`

评估结论：**需要**。定位为「前端模块集成工具包」，**不含业务组件、不含 runtime**。

| 导出 | 内容 | 依赖 |
|---|---|---|
| `@comlino/ui-modules/vite` | `comlinoModules(options)` Vite 插件：解析模块清单、生成 `virtual:comlino-modules`；**不配置代理**（dev 由后端同端口挂 Vite middleware，见 §7.2） | `vite`（peer） |
| `@comlino/ui-modules` | `mergeModuleExtensions()`：合并 components/actions/messages，同名加命名空间并 `console.warn` | `react`（类型 only） |
| `@comlino/ui-modules/layout` | 默认 admin 布局 DSL 常量（`Layout` + `Content` + `SitemapMenu` + `PageOutlet`），供示例直接引用或复制 | 无 |

默认 admin 布局（布局 DSL 在**布局运行时**里执行，`SitemapMenu` / `PageOutlet` 由 `SitemapApp` 保留注入，
无需自己注册；菜单数据来自 `toSitemapNavItems` 生成的 `session.menus`）：

```yaml
dsl: '1.0'
body:
  type: Layout
  props: { className: shell-root }
  children:
    - type: Content
      props: { className: shell-content }
      children:
        - type: SitemapMenu
          props:
            items: ${data.session.menus}
            collapsible: true
          events:
            onSelect:
              - action: navigate
                params: { to: '${event}' }
        - type: PageOutlet
```

注：`SitemapMenu` 的选中态由 `SitemapApp` 通过 `NavHighlightContext` 注入，DSL 无需声明。
`navigate` 动作由 `@pactor-app/router` 注册，布局里可直接引用。

不做：重写 Pactor runtime；内置组件库（用 `@pactor-app/ui`）；任何 Next 相关代码。

命名与现有 `ui-shared/ui-admin/ui-portal`（纯 YAML 资源包）区分。

## 10. 端到端数据流

```text
【构建期】
modules/profile  --pactor module pack-->  dist-module/  --npm pack-->  profile-0.1.0.tgz
                                              │
apps/portal  <-- pnpm add file:/npm --───────┘
     │
     └─ vite build ─ comlinoModules() 读 exports['./manifest'|'./client']
                      └→ virtual:comlino-modules → dist/web/{index.html,assets,module-manifest.json}

【运行期】
浏览器  ──GET /api/sitemap──────────────────────────►  webComponent
                                                       ├ loader: 应用 yaml + 各模块 dsl
                                                       ├ menus: 仅应用 sitemap.yaml → 权限过滤
                                                       └ layouts: 仅应用 yaml/layouts
        ◄──── SitemapResource(app,user,permissions,menus,layouts,pages,auth)
        ──GET /api/pages/pactor-app-profile:overview──►  PageResource 信封（独立授权）
        ──GET /modules/pactor-app-profile/0.1.0/**────►  模块静态资源
```

## 11. 改动清单

### 框架

| 包 | 改动 |
|---|---|
| `packages/web` | 新增 `pactor/module-pack.ts`（Manifest V1 解析）；`loader` 支持包内 `dist-module`；新增 `/api/sitemap`、`/api/pages/:id`、`/api/fragments/:id`；删除 4 条 `/api/runtime/*`；读 `snapshot.modules` 追加模块；启动指纹门禁 |
| `packages/web` | `vite/index.ts` 拆出 `createViteDevMiddleware` 供 ui-modules 复用 |
| `packages/service` | `HttpServerOptions.middleware`；`@fastify/middie` 按需注册；暴露 `httpServer` 供 HMR |
| `packages/core` | `application.schema.ts` 增 `clientRoot` / `moduleAssetsPath` / `loginPath` / `defaultLayout` |
| `packages/extensions` | `apply` 处理 `REBUILD_CLIENT` 写 `clientRevision`；`loadDeployment` 输出参与前端的模块清单 |
| `packages/ui-modules`（新） | Vite 插件 + `mergeModuleExtensions` + 默认布局 DSL |
| `packages/cli` | `comlino build` 真跑 Vite + 写 `module-manifest.json`；`check` 加前后端模块一致性校验 |
| 根 | `pnpm-workspace.yaml` / `tsconfig.json` 排除 `examples/personal-portal` |

### 示例（`examples/personal-portal`）

按 §3.2 重建；`modules/profile` 同时实现前端页面（2 页 + 1 自定义组件）与后端 API（1 个资源 + 1 个端点）与 1 条迁移。

## 12. 实施顺序（每个里程碑可独立验证）

| # | 里程碑 | 交付 | 验证命令 |
|---|---|---|---|
| M0 | 基础设施解耦 | 根 workspace/tsconfig 排除示例；`@fastify/middie` 可选接入 | `pnpm build && pnpm test` 仍全绿 |
| M1 | loader 能力 | `menus` 解析、`dist-module` Manifest V1 解析、模块静态资源映射 | 新增单测 |
| M2 | 端点收敛 | `/api/sitemap`、`/api/pages/:id`、`/api/fragments/:id`；删除 4 条 `/api/runtime/*` | 改后 `packages/web/test` 全绿 |
| M3 | ui-modules 包 | Vite 插件 + `mergeModuleExtensions` + 默认布局 DSL | 单测 + 示例能 build |
| M4 | 示例工程骨架 | `examples/personal-portal` 独立 workspace、`apps/portal` 前端+后端、单进程 dev | `pnpm dev` 浏览器可见 home |
| M5 | 模块双制品 | `modules/profile` pack 出 tgz + zip | `pack:module` / `pack:extension` |
| M6 | 跨工程引用 | `/tmp/consumer-app` 验证安装与生效 | §13.4 |
| M7 | 指纹门禁 | `module-manifest.json` + 启动校验 + `REBUILD_CLIENT` | §13.5 |

M0–M2 是框架改动，必须先完成；M3–M4 可并行；M5–M7 依赖前两者。

## 13. 验收

1. `cd examples/personal-portal && pnpm install && pnpm dev` → `http://127.0.0.1:8092` 单端口；浏览器渲染 home；登录后菜单出现 profile 分组；无权限用户看不到受限项；直接访问受限页面 URL 返回 403。
2. `pnpm build && pnpm start` → 单进程托管 `dist/web`，深链接刷新 200，`/api/*` 不被 SPA fallback 吞掉。
3. `cd modules/profile && pnpm pack:module && pnpm pack:extension` → 产出 tgz + zip。
4. **跨工程引用**：在 `/tmp/consumer-app`（不属于任何 workspace）新建工程，
   `pnpm add /abs/path/profile-0.1.0.tgz`，`config.web.modules` 加包名，
   `comlino extension install /abs/path/profile-0.1.0.zip` → `plan` → `apply`，
   `pnpm dev` 后模块页面与自定义组件生效，且应用 `sitemap.yaml` 中引用的菜单出现。
5. **指纹门禁**：改模块版本但不重新 build → 启动报 stale 错误并给出修复命令。
6. `pnpm test`（根）+ `pnpm --filter @comlino/web test` 通过；新增测试覆盖 module-pack 解析、sitemap 聚合过滤、指纹不匹配、路径穿越拒绝。

## 14. 风险

| 风险 | 处置 |
|---|---|
| `/api/runtime/*` 删除影响现存测试与 README | 同批更新 `packages/web/test`、`packages/web/README.md`、`packages/ui-*/README.md`、`skills/cml-page` |
| Vite 与 Cordis/Fastify 生命周期错配（HMR 在 listen 前建立） | dev 期显式排序：register middleware → listen → attach hmr.server；集成测试覆盖 |
| 模块 client bundle 的 external 与宿主 React 版本不一致 | 宿主 `resolve.dedupe: ['react','react-dom','pactor-app','@pactor-app/*']`；构建期校验 peer 版本区间 |
| 示例脱离根 workspace 后 CI 不再覆盖 | CI 增加独立 job：`cd examples/personal-portal && pnpm install --frozen-lockfile && pnpm build` |