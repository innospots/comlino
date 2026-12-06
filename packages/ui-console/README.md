# @comlino/ui-console

`@comlino/ui-console` 是 Console 公共企业域的 **Pactor 服务端页面资源包**。

它是 UI 资源包，不是 React 组件包，也不是完整的后台产品页面。

当前包含：

| 页面 | 类型 | 说明 |
|---|---|---|
| `console.home` | **默认页面** | Console 首页占位页，资源 `console.home:read` |
| `comlino.error.404` | **默认错误页** | 页面不存在，public |
| `comlino.error.forbidden` | **默认错误页** | 无权限访问，public |
| `comlino.error.internal` | **默认错误页** | 页面加载失败，public |
| `comlino.console.iam` | 基础页面 | 角色列表 + 新建角色，数据源 `/api/iam/roles` |
| `comlino.console.tenants` | 基础页面 | 租户列表 + 新建租户，数据源 `/api/tenants` |
| `comlino.console.dictionaries` | 基础页面 | 字典列表，数据源 `/api/system/dictionaries` |
| `comlino.console.settings` | 基础页面 | 设置列表，数据源 `/api/system/settings` |
| `comlino.console.audit` | 基础页面 | 审计筛选/分页，数据源 `/api/audit/operations` |

> **重要：**
>
> `console.home` 是默认页面；其余是**基础列表页面**，已经包含筛选、分页或
> 常用操作，但不是完整的产品工作流。页面调用的 API 仍然需要各自资源权限。

---

## 1. 资源如何加载

包结构：

```text
packages/ui-console/
  package.json
  module/
    package.json
  yaml/
    pages/
      home.page.yaml
      iam.page.yaml
      tenants.page.yaml
      audit.page.yaml
```

### 1.1 应用配置

```yaml
web:
  enabled: true
  mode: development
  resourceRoot: ./apps/portal/src/server/yaml
  publicRoot: ./apps/portal/public
  hmr: false
  modules:
    - '@comlino/ui-console'
```

`webComponent` 会：

1. 从应用根解析 `@comlino/ui-console/package.json`；
2. 定位包根；
3. 扫描：

```text
<package>/yaml/
<package>/module/yaml/
```

4. 加载 `.page.yaml` / `.page.yml`；
5. 校验 DSL、页面 id、节点和访问声明。

### 1.2 直接传给 `webComponent`

```ts
webComponent({
  modules: [
    { id: '@comlino/ui-console', root: 'packages/ui-console' }
  ]
})
```

`root` 指向包根，不是 `yaml/pages`。

### 1.3 通过扩展声明

```yaml
frontend:
  modules:
    - id: comlino.console-ui
      package: '@comlino/ui-console'
      targets: [admin, portal]
```

扩展只声明前端模块；页面资源仍由服务端 `webComponent` 加载。

---

## 2. 页面如何变成前端 JSON

```text
ui-console/yaml/pages/*.page.yaml
        ↓
PactorResourceLoader
        ↓
WebHostService 页级授权 + Fragment 解析
        ↓
GET /api/runtime/pages/:id
        ↓
JSON DSL
        ↓
浏览器 Pactor Runtime 渲染
```

页面 YAML 不会直接进入浏览器静态目录，也不会被前端直接 import。

示例：

```http
GET /api/runtime/pages/console.home
```

```json
{
  "dsl": "1.0",
  "page": {
    "id": "console.home",
    "title": "Home"
  },
  "access": {
    "type": "resource",
    "resource": "console.home:read"
  },
  "body": {
    "type": "Page",
    "props": { "title": "Comlino" },
    "children": [
      { "type": "Text", "props": { "text": "Welcome to Comlino" } }
    ]
  }
}
```

---

## 3. 默认页面：console.home

`packages/ui-console/yaml/pages/home.page.yaml`：

```yaml
dsl: '1.0'
page:
  id: console.home
  title: Home
access:
  type: resource
  resource: console.home:read
body:
  type: Page
  props:
    title: Comlino
  children:
    - type: Text
      props:
        text: Welcome to Comlino
```

Console contribution 在：

```text
packages/console/src/preset.ts
```

声明：

```ts
registrar.pages([
  {
    id: 'console.home',
    moduleId: 'comlino.console-ui',
    resource: 'console.home:read',
    targets: [target]
  }
])
```

所以：

- `console.home` 有真实 YAML；
- 页面资源映射为 `console.home:read`；
- 默认 navigation 的 `console.home` 可以找到页面；
- 没有权限时页面返回 403。

---

## 4. 常用错误页

由 `ui-console` 提供：

- `comlino.error.404`
- `comlino.error.forbidden`
- `comlino.error.internal`

它们都是 `public` 页面，只用于前端收到 404/403/500 后的展示和返回首页。
服务端不会自动把请求路由到这些页面；Pactor 客户端需要根据接口结果导航。

页面使用 `access: public`，避免错误页本身再触发权限失败。

## 5. 基础页面的边界

`comlino.console.iam`、`tenants`、`dictionaries`、`settings`、`audit` 已经是
常用列表页，包含：

- 页面级资源授权；
- `dataSources` 请求；
- 表格列；
- 租户/角色/审计的新增、筛选或分页；
- 错误提示。

但仍不包含：

- 完整详情页；
- 全部编辑/删除/审批工作流；
- 自定义业务面板；
- 租户切换器、导航壳等应用级布局。

页面通过 Pactor 原生组件实现，不依赖本包自定义 React 组件。

包内 `yaml/sitemap.yaml` 会由 `registerModule()` 合并到运行时 sitemap：
`/iam`、`/tenants`、`/audit`、`/dictionaries`、`/settings`。
应用仍可用自己的 sitemap 覆盖/扩展路径，但同一 id 或 path 不能重复。

---

## 6. 页面访问控制

支持：

```yaml
access:
  type: public
```

```yaml
access:
  type: resource
  resource: console.home:read
```

不写 `access`：

```yaml
page:
  id: comlino.console.iam
```

默认要求登录，不要求具体资源。

注意：

- 页面授权独立于菜单；
- 菜单隐藏不等于页面禁止访问；
- 表格/API 仍会独立授权；
- 示例页面不能绕过 API 权限。

---

## 7. 前端组件、样式和静态资源

当前包只有服务端 YAML：

- 没有 React/TSX 组件；
- 没有 CSS/SCSS；
- 没有图片、字体；
- 没有浏览器 Pactor Module Pack。

### 7.1 前端组件

当前页面只使用 Pactor 原生组件：

```text
Page / Flex / Typography / Breadcrumb / Card / Form / Field
Input / Textarea / Select / Button / Table / Pagination / Text
```

本包没有自定义 React 组件。需要 `FilterSelect`、`StatusBadge`、专用 Drawer/Panel
等组件时，应创建 Pactor Module 客户端包，在客户端 `SitemapApp` 的 components 中注册；
YAML 里只能引用已注册的组件 type。

当前服务端 `webComponent` 只负责页面资源，不编译或加载 TSX，也不会把远程 JS
注入页面。

### 7.2 样式

可选：

1. 应用 `public/` 中的全局样式；
2. Pactor 组件的 props/theme；
3. 前端 Module 构建产物中的样式。

### 7.3 静态资源

当前 `webComponent` 不自动托管 UI 包的 `assets/`。

图片/字体放在应用：

```text
apps/portal/public/images/logo.svg
```

页面引用：

```yaml
body:
  type: Image
  props:
    src: /images/logo.svg
```

由 `httpComponent.static` 提供。

---

## 8. 打包和引用

`package.json`：

```json
{
  "files": ["module", "yaml"],
  "dependencies": {
    "@comlino/ui-shared": "workspace:*"
  }
}
```

发布：

```bash
pnpm --filter @comlino/ui-console pack
pnpm publish --filter @comlino/ui-console
```

应用引用：

```json
{
  "dependencies": {
    "@comlino/ui-console": "workspace:*"
  }
}
```

```yaml
web:
  modules:
    - '@comlino/ui-console'
```

扩展引用：

```yaml
frontend:
  modules:
    - id: comlino.console-ui
      package: '@comlino/ui-console'
      targets: [admin, portal]
```

---

## 9. 测试

```bash
pnpm vitest run packages/web/test
```

覆盖：

- 页面 YAML 加载；
- 重复 page id；
- 非法 DSL；
- Module 注册；
- 页面授权；
- 未知页面 404。

`packages/console/test` 和 `tests/admin.test.ts` 覆盖 Console API 和运营接口授权。

---

## 10. 当前边界

1. `ui-console` 是服务端 YAML 资源包，不是 React 组件库。
2. 只有 `console.home` 是默认页面；其余是示例页面。
3. 示例页面没有完整 CRUD 和产品交互。
4. 基础页面已带包内 sitemap；应用可以补充或覆盖菜单/路径，但不能重复 id/path。
5. 页面 YAML 不会作为静态文件暴露。
6. YAML 页面经过服务端授权和过滤后以 JSON 返回。
7. 样式和静态资源不由本包自动托管。
8. Pactor Module Pack/客户端构建契约仍以锁定的上游 starter 为准。
