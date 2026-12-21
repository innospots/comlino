# @comlino/web

`@comlino/web` 是 **Pactor 的服务端适配层**。

它做三件事：

1. 读取服务端的 Pactor YAML 页面、菜单、布局和片段；
2. 根据当前用户和权限，返回 Pactor 需要的 sitemap、page、fragment 数据；
3. 把这些能力包装成一个 Cordis 组件，挂到 Comlino 应用里。

它不包含浏览器里的 Pactor 运行时，也不自己发明一套前端 DSL。

---

## 1. 先理解几个词

| 词 | 可以理解为 | 在本包里的含义 |
|---|---|---|
| **Pactor** | 前端页面运行时 | 读取 JSON DSL 渲染页面 |
| **Page** | 一个页面 | 一个 YAML 文件，包含 id、标题、组件树和访问规则 |
| **Sitemap** | 页面目录 | 哪些路径存在、对应哪个页面、需要什么权限 |
| **Layout** | 页面外壳 | 导航、侧边栏、页头等公共布局 |
| **Fragment** | 可复用片段 | 页面里通过 `FragmentRef` 引用的公共组件树 |
| **Module** | 前端功能模块 | 一个包含 Pactor 页面资源的包 |
| **Sitemap 首屏数据** | 首屏初始化数据 | 用户、权限、菜单、语言、布局和页面目录 |
| **Runtime API** | 前端读取数据的接口 | `/api/sitemap`、`/api/pages/:id`、`/api/fragments/:id` |
| **Resource** | 权限资源码 | 例如 `crm.customer:list`，决定页面/菜单是否可见 |

一句话：

> **Pactor 负责怎么渲染；`@comlino/web` 负责“给前端什么页面、什么菜单、有没有权限”。**

---

## 2. 它不做什么

为了避免误解，先说明边界：

- **不做浏览器端渲染**：浏览器端由 Pactor 客户端负责。
- **不做静态文件服务器**：生产静态文件由 `@comlino/service` 的 `httpComponent.static` 托管。
- **不定义第二套页面 DSL**：页面格式沿用 Pactor 原生 YAML/JSON。
- **不替代 IAM**：页面授权、菜单过滤依赖 Console IAM 或自定义权限端口。
- **不是安全沙箱**：YAML 只做结构和路径校验，不代表业务内容安全。

---

## 3. 模块划分

```text
packages/web/src/
  pactor/loader.ts    读取和校验 YAML 资源
  host/service.ts     组装 sitemap、页面授权、页面/片段
  component.ts        Cordis 组件，注册 /api/sitemap、/api/pages/:id、/api/fragments/:id 路由
  vite/index.ts       可选的 Vite middleware 适配器
  index.ts            公共入口
```

| 模块 | 负责什么 | 不负责什么 |
|---|---|---|
| `PactorResourceLoader` | 文件发现、YAML 解析、DSL 校验、重复 id 检查、路径安全、片段解析 | 用户身份、权限判断 |
| `WebHostService` | sitemap 聚合、页面授权、module 列表 | 读文件、注册 HTTP 路由 |
| `webComponent` | 装配 loader/host，注册运行时 API，接入可选的 Console 端口 | Pactor 客户端渲染 |
| `createViteDevMiddleware` | 开发期把 Vite 挂到现有 HTTP 服务 | 生产构建、第二个端口 |

---

## 4. 页面 YAML 怎么写

最简页面：

```yaml
dsl: '1.0'

page:
  id: crm.customer.list
  title: 客户列表

access:
  type: resource
  resource: crm.customer:list

body:
  type: Page
  props:
    title: 客户列表
  children:
    - type: Table
      props:
        dataSource: /api/crm/customers
```

### 4.1 页面结构

| 字段 | 必填 | 说明 |
|---|---|---|
| `dsl` | 是 | 当前只支持 `'1.0'` |
| `page.id` | 是 | 页面唯一 id，只允许字母、数字、`_`、`.`、`-` |
| `page.title` | 否 | 页面标题 |
| `body` | 是 | 一个 Pactor 节点，必须有 `type` |
| `body.props` | 否 | 传给组件的属性 |
| `body.children` | 否 | 子节点数组 |
| `body.events` | 否 | 事件绑定，原样传给客户端 |
| `access` | 否 | 页面访问规则 |
| `meta` | 否 | 页面元数据，例如 `path` |

### 4.2 页面访问规则

```yaml
# 任何人可访问
access:
  type: public
```

```yaml
# 必须登录，并且拥有 crm.customer:list 资源
access:
  type: resource
  resource: crm.customer:list
```

```yaml
# 不写 access：默认要求登录
```

规则：

- `public`：匿名用户可访问；
- `resource`：必须登录，并且当前用户拥有该资源；
- 不写 `access`：默认要求登录，不要求具体资源；
- 如果扩展贡献了 `pageResources` 映射，页面声明**和**映射中的资源都要满足：映射只能收紧，不能放宽（`resource` 页面不能靠删掉映射被打开，`public` 页面加上映射就变成受保护页面）；
- 页面的授权独立于菜单显示，菜单隐藏不等于页面不能访问。

菜单可见性同样取并集：sitemap 条目上的 `resource`、页面自身的
`access.resource`、`pageResources` 映射三者都要满足，因此菜单不能靠少写一个
`resource` 放行一个本来受保护的页面。

### 4.2.1 节点级 access（按钮 / 动作 / 字段）

页面整体放行之后，服务端还会按调用方裁剪页面**内部**：

```yaml
- type: Button
  access:
    requests:                       # 这个按钮的处理器会发起的请求
      - { method: POST, url: /api/iam/roles }
  props: { text: 新建角色 }

- type: Table
  access:
    fields:                         # 白名单；不在列表里的字段不会下发
      - code
      - name
      - { name: tenantId, resource: tenant.tenant:read }
```

| 字段 | 语义 |
|---|---|
| `resource` | 资源码或数组，必须全部持有 |
| `requests` | 每条 `METHOD url` 通过 `ApiRegistry.accessOf` 解析成接口声明的资源；解析不到即拒绝（失败关闭） |
| `fields` | 表格列 / 表单字段白名单，支持逐字段资源 |
| `denied` | `hidden`（默认）、`disabled`、`readonly` |

判定规则与 Java 版 `action-access` 一致：

- `Button` 的事件链（`request` / `call` 引用 / `if` 分支 / overlay 内嵌内容）
  里任一请求被拒绝，整个按钮移除；`Form` 保留但禁用；其他节点只移除该事件；
- 页面级 `http` dataSource 命中被拒接口时，整条 dataSource 移除；
- 放行的节点额外带上 Pactor 原生 `permission`，客户端用同一份权限码复核；
- `access` 是宿主字段，**不会**出现在返回的 DSL 里（Pactor 节点
  schema 是 `additionalProperties: false`，透传会让整页校验失败）。

这仍然只是展示层裁剪，不是授权：接口和数据层会对每个请求独立校验。

### 4.3 为什么页面授权不放在 HTTP 路由上？

运行时页面路由是公共路由：

```text
GET /api/pages/:id   access: public
```

原因是不同页面的访问规则不一样，必须进入页面后再判断。`WebHostService.page()`
会检查：

1. 页面是否存在；
2. 页面声明和 `pageResources` 要求的全部资源；
3. 当前用户是否是匿名；
4. 当前用户是否持有这些资源。

未通过时抛 `AuthenticationError`（401）或 `AuthorizationError`（403）；
页面不存在则抛 `NotFoundError`，映射为 404。

`/api/fragments/:id` 是 public 路由，但匿名调用方只能取到被某个 `public` 页面引用的
片段；已登录调用方拿到与页面相同的节点过滤结果。

---

## 5. 资源加载：文件从哪里来

### 5.1 页面目录

`PactorResourceLoader.load(root)` 会按顺序查找这些目录：

```text
<root>/pages/
<root>/yaml/pages/
<root>/src/server/yaml/pages/
<root>/module/yaml/pages/
```

支持 `.yaml` 和 `.yml`。重复的 `page.id` 会直接报错。

### 5.2 Sitemap

应用资源根的查找顺序：

```text
<root>/sitemap.yaml
<root>/yaml/sitemap.yaml
<root>/src/server/yaml/sitemap.yaml
```

通过 `registerModule()` 注册 UI 包时，还会合并包内：

```text
<package>/sitemap.yaml
<package>/yaml/sitemap.yaml
<package>/module/yaml/sitemap.yaml
```

重复 id 或 path 会直接报错。

格式：

```yaml
pages:
  - id: console.home
    path: /
    title: Home

  - id: crm.customer.list
    path: /customers
    resource: crm.customer:list
```

如果存在 sitemap，就使用它；如果没有 sitemap 但有页面，则自动生成简单目录：

```text
id     = page.id
path   = page.meta.path 或 /<page.id>
title  = page.title
```

`webComponent` 使用 `allowPagesWithoutSitemap: true`，所以空目录不会阻止启动。
独立调用 `new PactorResourceLoader()` 时默认要求有页面或 sitemap。

### 5.3 Layout 和 Fragment

查找目录：

```text
<root>/layouts/
<root>/yaml/layouts/
<root>/src/server/yaml/layouts/

<root>/fragments/
<root>/yaml/fragments/
<root>/src/server/yaml/fragments/
```

id 优先取文件里的 `id`；没有 `id` 就用相对路径去掉 `.yaml/.yml`。

### 5.4 前端模块

```ts
await loader.registerModule({
  id: 'example.customer-ui',
  root: './modules/customer'
})
```

会扫描模块下的：

```text
<module>/yaml/
<module>/module/yaml/
```

只加载 `.page.yaml` / `.page.yml` 页面文件。重复 module id 或 page id 会报错。

---

## 6. WebHostService：Sitemap 与页面授权

### 6.1 创建 host

```ts
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const loader = new PactorResourceLoader()
await loader.load('apps/portal/src/server/yaml')

const host = new WebHostService({
  applicationId: 'my-app',
  loader,
  defaultLayout: 'admin',
  pageResources: new Map([
    ['crm.customer.list', 'crm.customer:list']
  ])
})
```

### 6.2 Sitemap 返回什么

```ts
const data = await host.mergedSitemap(requestContext)
```

返回 Pactor 原生 `SitemapResource` 信封：`app`、`user`、`permissions`、`menus`、`layouts`、
`pages`、`auth`、`locale`。`layout` 是默认布局名；`layouts` 保存布局 DSL。没有
`/api/runtime/bootstrap` 兼容层。

说明：

- `permissions` 来自 `PermissionPort`；没有端口时为空；
- 菜单只来自应用 `sitemap.yaml`，模块或页面包的 `menus` 会被忽略；
- 页面条目按页面 `access` 和有效资源过滤；
- 页面目录、菜单、布局和身份信息都在同一个 Sitemap 信封中返回。

### 6.3 页面授权

```ts
const page = await host.pageResource('crm.customer.list', requestContext)
```

授权顺序：

1. 页面不存在 → 404；
2. `page.access.type === 'resource'` → 使用页面声明的资源；
3. 否则看 `pageResources` 是否有该页面映射；映射可以给 `public`/未声明页面增加资源保护；
4. 如果最终得到资源：
   - 匿名用户直接拒绝；
   - 当前权限集合必须包含该资源；
5. 如果没有资源：
   - `public` 页面允许匿名；
   - 其他页面要求登录。

页面返回前会解析 `FragmentRef`。

### 6.4 Sitemap 过滤

```ts
const menus = await host.sitemap(requestContext)
```

只返回：

- 没有 `resource` 的条目；
- 或者当前权限集合包含该资源的条目。

注意：sitemap 没写 `resource` 的条目会被所有访问者看到，包括匿名用户。
如果某个页面本身是私有的，请在应用 sitemap 条目上补 `resource`，或者不要放进公共 sitemap。
菜单可见性不是授权；页面和 API 仍独立校验。

---

## 7. 运行时 API

`webComponent` 注册以下原生路由。路径与形状是 `@pactor-app/app` 的 `SitemapApp`
默认值，客户端不需要写任何映射：

| 路径 | 访问策略 | 说明 |
|---|---|---|
| `GET /api/sitemap` | public（按权限裁剪） | 聚合 sitemap：app / user / permissions / pages / menus / layouts / auth / locale |
| `GET /api/pages/:id` | public（页级独立授权） | `PageResource` 信封，DSL 在 `schema` 下 |
| `GET /api/fragments/:id` | public（同页级） | `FragmentResource` 信封 |

这些路由使用 `responseMode: 'native'`，不套 `Result` 信封，符合 Pactor 原生协议。

**已删除**（BREAKING，v0.1 后无兼容层）：`/api/runtime/bootstrap`、
`/api/runtime/sitemap`、`/api/runtime/pages/:id`、`/api/runtime/modules`。
客户端需要的模块信息在构建期已固化进 bundle，运行期不再下发。

### 7.1 页面 id 命名空间

| 来源 | 页面 id | 对外 path |
|---|---|---|
| 应用 `src/server/yaml/pages/*.page.yaml` | 文件内 `page.id` 原样 | `sitemap.yaml` 的 `pages[].path`，缺省 `/<page.id>` |
| 打包模块 `dist-module/` | `<manifest.id>:<pageId>` | `manifest.basePath + page.path` |
| 纯 YAML 包（`@comlino/ui-*`） | 保持原 id | 同应用规则 |

模块页 id 带 `:`，Fastify 的 `:id` 参数可原样匹配（已实测），无需编码。

### 7.2 Sitemap 示例

```http
GET /api/sitemap
Cookie: comlino_session=<token>; comlino_tenant=t1
```

浏览器数据域以服务端 session 为准，cookie 只是显示镜像；URL 查询参数不参与作用域解析，
也不需要附加 scope 请求头。程序化调用可用 `Authorization: Bearer <token>` 加
`x-comlino-tenant: t1`（默认 `security.scopeHeaders: any`；设为 `service-only` 时仅
service/system 身份可用作用域 header）。

```json
{
  "id": "portal",
  "resourceType": "sitemap",
  "version": 1,
  "dslVersion": "1.0",
  "app": { "id": "portal", "name": "Portal" },
  "layout": "admin",
  "auth": { "loginPath": "/login" },
  "layouts": { "admin": { "dsl": "1.0", "body": { "type": "Layout" } } },
  "pages": [
    { "id": "console.home", "path": "/", "title": "Home", "version": 1 },
    { "id": "pactor-app-profile:overview", "path": "/profile/overview", "title": "概览", "version": 1 }
  ],
  "menus": [
    { "id": "home", "type": "page", "title": "首页", "pageId": "console.home", "path": "/" }
  ],
  "user": { "id": "u1", "kind": "user", "name": "Alice" },
  "permissions": ["crm.customer:list"],
  "locale": "zh-CN"
}
```

匿名请求不返回 `user` / `permissions`，且 `pages` 只保留 `access: public` 的页面。

**强制改密受限会话**：当会话因 `passwordChangeRequired` 或过期的 `credential.expiresAt`
带有 `PASSWORD_CHANGE_REQUIRED` 限制时，`/api/sitemap` 的 `auth` 会包含
`passwordChangeRequired: true` 与 `passwordChangePath`；`pages` / `menus` 只保留公开页面和
改密页（默认 page id `comlino.admin.change-password`，可用 `web.passwordChangePageId` 覆盖），
`permissions` 为空数组；`/api/pages/:id` 仅允许公开页面与改密页，其他页面返回
`AUTH.PASSWORD_CHANGE_REQUIRED`（403），`/api/fragments/:id` 只允许公开页面的片段。
普通会话保持原有响应结构不变。

**菜单只来自应用 `sitemap.yaml`**：模块 sitemap 的 `menus` 被忽略（打包期也会 strip），
避免"两份菜单真相"。过滤规则：条目 `resource` 需命中权限；`page` 条目跟随目标页面可见性；
`group` 子项全被过滤则整组移除。

### 7.3 页面示例

```http
GET /api/pages/pactor-app-profile:overview
```

```json
{
  "id": "pactor-app-profile:overview",
  "resourceType": "page",
  "version": 1,
  "dslVersion": "1.0",
  "schema": {
    "dsl": "1.0",
    "page": { "id": "overview", "title": "概览" },
    "body": { "type": "Page", "props": { "title": "概览" } }
  }
}
```

未登录访问非 public 页面返回 **401**，已登录无权限返回 **403**，未知 id 返回 **404**。

### 7.4 打包模块静态资源

打包模块的 `dist-module/assets/` 挂到 `/modules/<manifest.id>/<manifest.version>/`，
只读、防目录穿越、走 `HttpServerOptions.assets`（框架自有静态挂载，不经 API registry）。
`WebHostService.assetMounts()` 返回这些映射，`httpComponent` 自动收集。

---

## 8. 如何挂载

```ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent } from '@comlino/service'
import { webComponent } from '@comlino/web'

const app = new ComlinoApplication({
  // ...
  components: [
    apiComponent(),

    webComponent({
      root: 'apps/portal/src/server/yaml',
      modules: [
        { id: 'example.customer-ui', root: 'modules/customer' }
      ]
    }),

    httpComponent({
      listen: true,
      after: ['web']
    })
  ]
})
```

要点：

- `webComponent` 依赖 `config`、`i18n`、`api`；
- 必须放在 `httpComponent` 之前；
- `httpComponent.after` 要包含 `web`，否则 HTTP 可能先 freeze 路由；
- `root` 不传时使用 `config.web.resourceRoot`；
- `config.web.modules` 也可以配置模块包名，组件会从应用根目录解析 `package.json`；
- 缺失的可选 UI 包不会让服务端启动失败，但构建工具应报告缺失模块。

### 8.1 配置示例

```yaml
web:
  enabled: true
  mode: production
  resourceRoot: ./apps/portal/src/server/yaml
  publicRoot: ./apps/portal/public
  hmr: false
  modules:
    - example.customer-ui
```

---

## 9. 如何扩展

### 9.1 增加页面

方式一：在资源根目录创建 YAML：

```text
apps/portal/src/server/yaml/pages/customer.page.yaml
```

方式二：扩展在 contribution 中声明页面：

```ts
registrar.pages([
  {
    id: 'crm.customer.list',
    moduleId: 'example.customer-ui',
    resource: 'crm.customer:list',
    path: '/customers',
    targets: ['portal']
  }
])
```

实际页面 DSL 由模块的 YAML 资源提供，contribution 负责声明页面 id 和所需资源。

### 9.2 增加前端模块

在扩展 manifest 中声明：

```yaml
frontend:
  modules:
    - id: example.customer-ui
      path: ./modules/customer
      targets: [portal]
```

或者应用配置：

```yaml
web:
  modules:
    - example.customer-ui
```

模块目录内放置：

```text
modules/customer/
  yaml/
    pages/
      customer.page.yaml
```

### 9.3 增加布局和片段

```text
yaml/
  layouts/
    admin.layout.yaml
  fragments/
    header.fragment.yaml
```

页面里引用 Fragment：

```yaml
body:
  type: FragmentRef
  props:
    id: header
```

`WebHostService.page()` 会把引用替换成片段内容；循环引用超过深度限制会报错。

### 9.4 自定义权限和菜单

`WebHostService` 不直接依赖 Console，而是通过两个端口：

```ts
interface PermissionPort {
  effectiveResourceCodes(principal, scope): Promise<ReadonlySet<string>>
}

interface NavigationPort {
  visible(allowedResources: ReadonlySet<string>): Promise<unknown>
}
```

默认：

- 没有 `PermissionPort` → 权限集合为空；
- 没有 `NavigationPort` → 菜单为空。

`webComponent` 会自动从 `ctx.get('iam')` / `ctx.get('navigation')` 解析；没有就降级。

---

## 10. Vite 开发适配

开发期可以复用现有 HTTP 端口，不启动第二个监听：

```ts
import { createViteDevMiddleware } from '@comlino/web/vite'

const vite = await createViteDevMiddleware({
  root: 'apps/portal',
  publicDir: 'public',
  host: '127.0.0.1'
})

// 把 vite.middleware 挂到现有 HTTP 服务
// 关闭时：
await vite.close()
```

注意事项：

- `vite` 是可选依赖，需要应用自己安装；
- 只支持 middleware 模式；
- 当前适配器不负责完整的同端口 HMR upgrade 细节，生产构建仍由 Vite 构建流程完成；
- 不要把开发服务器暴露到公网。

---

## 11. 安全规则

- 服务端 YAML 不放进静态目录，只能通过授权 API 读取；
- 资源根必须是真实目录；缺失、文件或 symlink root 会启动失败；
- 资源路径必须位于配置根目录内，拒绝路径逃逸；
- 页面、sitemap、layout、fragment 和模块目录拒绝符号链接；
- sitemap path 必须以 `/` 开头，拒绝 query/hash 和 `..`，并按去尾部斜杠后的路径检查重复；
- sitemap/resource/access 使用与 API 一致的资源码格式；
- page meta.path 必须为绝对路径，不能包含 query、hash 或 `..`；
- 页面 DSL 校验版本、id、body、children 深度（最多 128 层）和 node 结构；片段递归最多 32 层；
- 重复 page id、layout id、fragment id、module id 都会报错；
- 没有 `access` 的页面默认要求登录；
- `resource` 页面必须同时通过身份和资源校验：匿名返回 401，已登录无资源返回 403；
- 菜单隐藏不是授权，页面和 API 仍要独立校验；
- sitemap 条目可以单独声明 `resource`，否则默认公开可见；
- 前端模块只注册本地包/相对路径，不加载远程 JS。

---

## 12. 测试

```bash
pnpm vitest run packages/web/test
```

覆盖：

- 页面、sitemap、fragment 加载；
- 重复 page id、非法 DSL、非法 resource、重复 sitemap path；
- 缺失根目录、symlink root、非法 fragment；
- Module 注册；
- 菜单和权限过滤；
- 页面授权；
- 未知页面 404；
- CLI 的资源根校验。

---

## 13. 当前边界

1. 本包不包含 Pactor 浏览器运行时，也不包含 Pactor 客户端组件实现。
2. Manifest V1 的 `dist-module/` 解析、页面命名空间、`basePath` 和模块资源挂载已实现；
   无 `dist-module/` 的页面包回退读取 `yaml/` 和 `module/yaml/`。
3. 同端口 Vite middleware、共享 HTTP listener 和 HMR upgrade 已提供；完整生产构建由
   `@comlino/ui-modules/vite` 和应用的 `vite build` 负责。
4. `defaultLayout` 可配置；未配置时使用第一个声明的布局。布局选择和布局链由 sitemap
   与 Pactor 运行时解析。
5. sitemap 条目不会自动校验对应 page id 是否存在；需要构建/测试阶段额外检查。
6. 已安装模块中的页面资源错误会让启动失败；未安装的 `config.web.modules` 包仍只由构建步骤报告。
7. 页面授权依赖传入的 `PermissionPort`；没有 IAM 时资源页面会拒绝访问。
8. 模块和页面包的 sitemap `menus` 会被忽略；导航只由应用 sitemap 定义。

---

## 14. API 速查

| 导出 | 用途 |
|---|---|
| `PactorResourceLoader` | 加载页面、sitemap、布局、片段和模块 |
| `WebHostService` | sitemap 聚合、页面授权、modules |
| `webComponent` | 注册运行时 API 的 Cordis 组件 |
| `createViteDevMiddleware` | 同端口 Vite middleware |
| `validateResourceRoot` | CLI/测试用资源根校验 |
| `assertClientBundleFresh` | 校验构建期模块指纹与当前模块集合 |
| `PactorPage` / `PactorNode` | 页面 DSL 类型 |
| `SitemapEntry` | sitemap 类型 |
| `AuthorizationError` / `NotFoundError` | 页面授权/不存在错误（来自 base） |

### 公共子路径

| 子路径 | 用途 |
|---|---|
| `@comlino/web` | 全部公共导出 |
| `@comlino/web/pactor` | 资源加载器 |
| `@comlino/web/host` | WebHostService 和端口 |
| `@comlino/web/vite` | Vite middleware 适配器 |
