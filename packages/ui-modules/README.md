# @comlino/ui-modules

把一个应用里**已安装的前端模块**静态集成进浏览器 bundle 的工具包。

它只做一件事：把 `pactor module pack` 产出的模块（`dist-module/`）在构建期静态
`import` 进来，合并成 `SitemapApp` 需要的 `components` / `actions` / `messages`。

它**不含**业务组件，也**不含** Pactor runtime。

---

## 1. 为什么需要这个包

「禁止远程 JS」是 Comlino 的硬约束（见 `schemas/config/extension.schema.json` 的
`frontend.modules` 与 `packages/extensions` 的 `REMOTE_JS` 校验）。因此模块的客户端代码
**不能**在运行期由浏览器 `import(url)` 加载 —— 只能在构建期静态引入。

而构建期要知道「装了哪些模块」，唯一可信来源是已安装制品。这个包负责读它。

---

## 2. 三个入口

| 入口 | 运行环境 | 内容 |
|---|---|---|
| `@comlino/ui-modules` | **浏览器安全**（无 Node 内建） | `mergeModuleExtensions()`、CSRF/作用域 cookie 辅助 |
| `@comlino/ui-modules/vite` | Node | `comlinoModules()` Vite 插件、`generateModulesCode()`、`readConfiguredModules()` |
| `@comlino/ui-modules/discover` | Node | `discoverFrontendModules()` |
| `@comlino/ui-modules/layout` | 两侧皆可 | 默认 admin 布局 DSL 文档 |

根入口刻意不导出 Node 相关 API：客户端代码 `import { mergeModuleExtensions }` 不会把
`node:fs` 拉进 bundle。有测试沿源码 import 图遍历验证这一点
（`packages/ui-modules/test/ui-modules.test.ts` 的 `browser safety`）。

---

## 3. 用法

### 3.1 Vite 配置

```ts
// vite.config.ts
import { comlinoModules } from '@comlino/ui-modules/vite'

export default defineConfig({
  plugins: [
    comlinoModules({ target: 'portal' })
  ],
  resolve: {
    // 模块 client bundle 把 react/pactor 设为 external，宿主必须去重
    dedupe: ['react', 'react-dom', '@pactor-app/app', '@pactor-app/core', '@pactor-app/runtime', '@pactor-app/ui']
  }
})
```

`target` 必须与 `extension.yaml` 的 `frontend.modules[].targets` 匹配。
不传 `modules` 时，插件读 `config/application.dev.yaml` 的 `web.modules`。

### 3.2 应用入口

```tsx
// src/web/App.tsx
import { SitemapApp } from '@pactor-app/app'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'

const { components, actions, messages } = mergeModuleExtensions(moduleExtensions)

export function App() {
  return (
    <SitemapApp
      sources={['/api/sitemap']}
      components={components}
      actions={actions}
      messages={messages}
    />
  )
}
```

`virtual:comlino-modules` 生成的内容等价于：

```ts
import "profile-ui/styles.css"
import { extensions as ext_0 } from "profile-ui/client"

export const moduleExtensions = {
  "pactor-app-profile": ext_0
}
export const moduleManifests = [{ "id": "pactor-app-profile", "version": "0.1.0", "package": "profile-ui" }]
```

模块样式用 side-effect import 注入（CSS 没有 default export），因此 `App.tsx` 无需逐个引入。
未导出 `./styles.css` 的模块跳过该行。

### 3.3 数据域切换辅助（浏览器安全）

根入口导出浏览器端的数据域切换辅助：

```ts
import { switchScope, SCOPE_CHANGED_EVENT } from '@comlino/ui-modules'

const result = await switchScope({ tenantId: 't1', workspaceId: 'w1' })
if (result.ok) {
  console.log(result.scope, result.scopeVersion)
}

window.addEventListener(SCOPE_CHANGED_EVENT, () => {
  // 数据域切换成功后重新加载页面 dataSources
})
```

`switchScope()` 调用 `POST /api/auth/scope`（自动带 CSRF 头），服务端先校验归属，再
更新权威 session 数据域并返回镜像 cookie；成功后派发 `comlino:scope-changed` 事件。
`SCOPE_ENDPOINT`、`TENANT_COOKIE` / `WORKSPACE_COOKIE` / `PROJECT_COOKIE` 常量同样从
根入口导出（它们是默认名称）。浏览器数据域以服务端 session 为准，不要手改 cookie 或把
scope 放进 URL。

### 3.4 可配置 Cookie 名称（浏览器安全）

服务端 `security.cookie.names` 可覆盖 `session`/`csrf`/`tenant`/`workspace`/`project`
五类 cookie 名称，省略项使用默认 `comlino_*`。浏览器入口应在渲染前加载服务端解析结果：

```tsx
// src/web/main.tsx
import { loadRuntimeCookieNames } from '@comlino/ui-modules'

void loadRuntimeCookieNames().finally(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
})
```

`loadRuntimeCookieNames()` 读取公开端点 `GET /api/runtime-config` 的 `cookieNames` 并写入
当前客户端运行时；失败时保留当前/默认名称。相关 API：

- `configureCookieNames(overrides?)` / `getCookieNames()` / `DEFAULT_COOKIE_NAMES`；
- `readCsrfToken(cookieHeader?, cookieName?)`、`withCsrfHeader(request, cookieHeader?, cookieName?)`：
  默认读取当前配置的 CSRF cookie 名称，也支持显式传入名称；
- `switchScope(selection, options)` 自动使用当前 CSRF 名称，可用 `options.csrfCookieName` 覆盖。

读取作用域镜像 cookie 时使用 `getCookieNames().tenant` / `.workspace` / `.project`，不要
写死默认常量。

---

## 4. 模块从哪里来

`discoverFrontendModules()` 按以下顺序合并，按 `manifest.id` 去重、按 id 排序（保证构建可复现）：

| 来源 | 条件 |
|---|---|
| `config.web.modules` | 应用显式声明 |
| 已**启用**的扩展制品 | `config/extensions.yaml` 里该扩展 `targets[target] === true`，且 `frontend.modules[]` 的 `targets` 含当前 target |
| `options.overrides` | 工具链/测试显式注入 |

**只有已启用**的扩展才参与：仅安装未启用的扩展不应出现在 bundle 里，与服务端行为一致。

### 4.1 两种模块引用

| 声明 | 解析方式 | 生成代码 |
|---|---|---|
| `{ id, package: 'profile-ui' }` | 应用 `node_modules` 解析 | `import … from "profile-ui/client"` |
| `{ id, path: './module' }`（模块在制品内） | 相对于制品根目录 | `import … from "/abs/…/dist-module/client/index.js"` |

`path` 形式的模块随扩展制品一起分发，无法经 `node_modules` 解析，因此生成绝对路径 import。
服务端从同一根目录提供页面与 assets（`/modules/<id>/<version>/`）。

### 4.2 失败与警告

| 情况 | 行为 |
|---|---|
| `config.web.modules` 声明的包未安装 | **抛错**（`ModuleDiscoveryError`），提示安装命令 |
| 扩展声明了模块但包未安装 | **警告**并跳过（扩展本身可能只提供后端） |
| 模块包无 `./client` 导出（纯 YAML 包） | **警告**并跳过（页面仍由服务端加载） |
| 同一 `manifest.id` 被声明多次 | **警告**，保留第一个 |
| 扩展 `targets` 不含当前 target | 跳过，不警告 |

不静默失败的理由：少一个模块会让页面 404，表现为「装了但看不见」，最难排查。

---

## 5. 默认 admin 布局

`layout` 入口提供一份可用的布局 DSL：

```ts
import { defaultAdminLayout, defaultAdminLayoutYaml, DEFAULT_ADMIN_LAYOUT_NAME } from '@comlino/ui-modules/layout'
```

`defaultAdminLayoutYaml()` 输出可直接写入 `src/server/yaml/layouts/admin.layout.yaml`。
它只描述外壳（`Layout` + `SitemapMenu` + `PageOutlet`），菜单数据来自
`${data.session.menus}` —— 由 `SitemapApp` 依据 `/api/sitemap` 的 `menus` 生成。

这是可复制的起始布局，不是框架强制的 admin 布局。应用可以按自身导航设计替换；
Rail / 二级导航属于应用局部实现。

**不依赖 `@pactor-app/shell`**：其 client 入口硬依赖 `next/navigation`、`next/link`，
且会引入 `next >= 15` peer。

---

## 6. 边界

- 不做运行期动态 `import`，不生成远程 URL（安全约束）。
- 不含业务组件、不含 Pactor runtime、不含任何 Next 代码。
- 不负责执行 `vite build` 本身；`comlinoModules()` 在真实构建的 `closeBundle` 阶段写入
  `comlino-modules.json` 模块指纹。
- 不做模块版本兼容检查（由 `extension.yaml` 的 `compatibility` 约束）。

---

## 7. 测试

```bash
pnpm vitest run packages/ui-modules/test
```

覆盖：扩展合并与冲突报告、`web.modules` 两种 YAML 写法、模块发现（config/扩展/`path`
形式/未启用/跨 realm/重复声明）、`exports` 缺 `./package.json` 时的目录回退、虚拟模块生成
（静态 import、无动态 import、无远程 URL）、Vite 插件 resolve/load、浏览器安全 import 图、
默认布局 DSL 合法性。
