# @comlino/ui-shared

`@comlino/ui-shared` 是 Comlino 公共 UI 的 **Pactor 服务端资源包**。

它当前只包含：

```text
module/package.json       # Pactor Module 标记
yaml/pages/               # 服务端页面 DSL
```

它**不包含**：

- React 客户端代码；
- CSS 文件；
- 图片/字体等静态资源；
- 浏览器端 Pactor Runtime。

一句话：

> **UI 包里的 YAML 不是前端 import 的模块，而是服务端资源；浏览器拿到的是经服务端加载、过滤、授权后返回的 JSON DSL。**

---

## 1. 先理解数据流

```text
UI 包 yaml/pages/*.page.yaml
        ↓
PactorResourceLoader（服务端）
        ↓
WebHostService 授权 / 页面过滤 / Fragment 解析
        ↓
GET /api/runtime/pages/:id
        ↓
JSON DSL
        ↓
浏览器 Pactor Runtime 渲染
```

所以：

- YAML 不会被打进浏览器 bundle；
- YAML 不会放在静态目录直接下载；
- 前端不直接 import `@comlino/ui-shared/yaml/...`；
- 页面是否可见由服务端页面授权和接口权限决定；
- 前端只拿到处理后的 JSON。

---

## 2. 当前包结构

```text
packages/ui-shared/
  package.json
  module/
    package.json
  yaml/
    pages/
      shared-home.page.yaml
```

### 2.1 `package.json`

```json
{
  "name": "@comlino/ui-shared",
  "version": "0.1.0",
  "type": "module",
  "files": ["module", "yaml"]
}
```

`files` 决定发布包中包含哪些目录。当前发布时只包含 `module/` 和 `yaml/`。

### 2.2 `module/package.json`

```json
{
  "name": "@comlino/ui-shared",
  "version": "0.1.0",
  "type": "module"
}
```

它目前是 Pactor Module 的**标记文件**，不是完整的 Pactor Module Pack descriptor。
`webComponent` 加载服务端 YAML 时使用的是包根目录和 YAML 约定，不依赖这里的
运行时字段。

### 2.3 `yaml/pages/`

每个 `.page.yaml` 是一个页面。当前有：

```text
yaml/pages/shared-home.page.yaml
```

页面：

```yaml
dsl: '1.0'

page:
  id: comlino.shared.home
  title: Home

body:
  type: Page
  props:
    title: Comlino
```

没有 `access` 的页面默认要求登录；如果希望公开页面，应显式声明：

```yaml
access:
  type: public
```

---

## 3. YAML 如何被加载

### 3.1 通过应用配置

```yaml
web:
  enabled: true
  mode: development
  resourceRoot: ./apps/portal/src/server/yaml
  publicRoot: ./apps/portal/public
  hmr: false
  modules:
    - '@comlino/ui-shared'
    - '@comlino/ui-console'
```

`webComponent` 会：

1. 从应用根解析 `@comlino/ui-shared/package.json`；
2. 找到包根目录；
3. 扫描：

```text
<package>/yaml/
<package>/module/yaml/
```

4. 只加载 `.page.yaml` / `.page.yml`；
5. 校验页面 id、DSL、body、children 和访问声明。

本包的页面位于：

```text
<package>/yaml/pages/shared-home.page.yaml
```

会被扫描到。

### 3.2 直接传给 `webComponent`

```ts
webComponent({
  modules: [
    { id: '@comlino/ui-shared', root: 'packages/ui-shared' }
  ]
})
```

`root` 指向包根，不是 `yaml` 目录。

### 3.3 通过扩展 manifest

扩展可以把前端模块声明为：

```yaml
frontend:
  modules:
    - id: comlino.shared-ui
      package: '@comlino/ui-shared'
      targets: [admin, portal]
```

注意：

- `package` 和 `path` 二选一；
- `targets` 必须是扩展自身 targets 的子集；
- 前端 Module 的客户端构建由 Pactor 构建流程负责；
- 服务端页面加载由应用 `webComponent` 配置或扩展装配完成。

---

## 4. 页面如何被前端使用

### 4.1 读取 bootstrap

```http
GET /api/runtime/bootstrap
```

返回用户、权限、菜单、布局、语言、时区、模块列表。

### 4.2 读取页面

```http
GET /api/runtime/pages/comlino.shared.home
```

返回 JSON：

```json
{
  "dsl": "1.0",
  "page": {
    "id": "comlino.shared.home",
    "title": "Home"
  },
  "body": {
    "type": "Page",
    "props": {
      "title": "Comlino"
    }
  }
}
```

浏览器 Pactor Runtime 用这份 JSON 渲染组件树。

### 4.3 页面授权

`access` 支持：

```yaml
access:
  type: public
```

或：

```yaml
access:
  type: resource
  resource: crm.customer:list
```

没有 `access`：默认要求登录。

页面授权独立于菜单显示；菜单隐藏不等于页面禁止访问，API 仍会独立授权。

---

## 5. 页面资源的组织方式

### 5.1 页面

```text
yaml/
  pages/
    shared-home.page.yaml
```

页面可以包含：

```yaml
dsl: '1.0'
page:
  id: comlino.shared.home
  title: Home
access:
  type: public
body:
  type: Page
  props:
    title: Comlino
  children:
    - type: Button
      props:
        text: Open
      events:
        onClick:
          - action: message
            params:
              text: Hello
              messageType: success
```

### 5.2 Sitemap

应用 `resourceRoot` 可以放 `sitemap.yaml`：

```text
<resourceRoot>/sitemap.yaml
```

```yaml
pages:
  - id: comlino.shared.home
    path: /
    title: Home
    resource: console.home:read
```

通过 `webComponent` 的 `modules` / `config.web.modules` 注册 UI 包时，
`registerModule()` 会加载包内的 `sitemap.yaml` / `yaml/sitemap.yaml` /
`module/yaml/sitemap.yaml`，并与应用 resourceRoot 的 sitemap 合并。
重复 id 或 path 会报错，因此包内路径应避免和应用根 sitemap 冲突。

如果没有 sitemap 但有页面，应用资源根的 loader 会自动生成简单目录：

```text
path = page.meta.path 或 /<page.id>
```

### 5.3 Layout 和 Fragment

```text
yaml/layouts/
yaml/fragments/
```

页面引用 Fragment：

```yaml
body:
  type: FragmentRef
  props:
    id: header
```

服务端会把 Fragment 展开后返回给前端。

---

## 6. 前端组件、样式和静态资源

这是当前包最容易误解的地方。

### 6.1 当前实现：只有服务端 YAML

`@comlino/ui-shared` 当前**没有**：

- React/TSX 前端组件；
- CSS/SCSS；
- 图片、字体、图标；
- 浏览器端 Pactor Module Pack。

所以当前包不需要前端构建，也不需要把 YAML import 到浏览器。

### 6.2 如果需要自定义前端组件

需要走 Pactor 原生 Module 机制，而不是在 `yaml/` 里 import TSX：

```text
ui-package/
  module/
    package.json       # Pactor Module 描述
    dist/              # 构建后的客户端入口
  yaml/
    pages/
  assets/
```

组件注册、Module Pack descriptor、客户端构建属于 Pactor 前端构建阶段；
当前仓库的服务端 `webComponent` 不负责编译或加载自定义 TSX。

### 6.3 如果需要样式

当前 `yaml/` 页面没有内置 CSS 文件引用机制。可选做法：

1. **应用级样式**：放在应用 `public/`，由 `httpComponent.static` 提供；
2. **Pactor 组件 props/theme**：通过 DSL 传递样式属性或主题；
3. **前端 Module 构建产物**：样式随 Pactor Module 的客户端构建一起发布。

不要假设 `@comlino/ui-shared/yaml` 会被浏览器直接访问。

### 6.4 如果需要图片、字体等静态资源

当前 `webComponent` 不托管 UI 包的 `assets/`。

两种方式：

#### 应用 public

把资源放到应用的 `publicRoot`：

```text
apps/portal/public/
  images/logo.svg
  fonts/app.woff2
```

由 `httpComponent.static` 提供：

```yaml
body:
  type: Image
  props:
    src: /images/logo.svg
```

#### 由 Pactor Module 客户端构建

资源作为前端 Module 的构建产物，和客户端组件一起发布。

当前 `@comlino/ui-shared` 没有 `assets` 目录，也没有自动复制静态资源的逻辑。

---

## 7. 如何打包

### 7.1 npm 包

当前包：

```json
{
  "files": ["module", "yaml"]
}
```

发布时：

```bash
pnpm --filter @comlino/ui-shared pack
# 或
pnpm publish --filter @comlino/ui-shared
```

生成包只包含：

```text
module/
yaml/
package.json
```

### 7.2 应用安装

```bash
pnpm add @comlino/ui-shared
```

然后在应用配置中引用：

```yaml
web:
  modules:
    - '@comlino/ui-shared'
```

### 7.3 Workspace 本地引用

```yaml
# pnpm-workspace.yaml
packages:
  - packages/*
  - apps/*
```

```json
{
  "dependencies": {
    "@comlino/ui-shared": "workspace:*"
  }
}
```

开发时不需要先 pack，直接通过 workspace 解析。

### 7.4 扩展引用

扩展 manifest：

```yaml
frontend:
  modules:
    - id: comlino.shared-ui
      package: '@comlino/ui-shared'
      targets: [admin, portal]
```

扩展打包进 `.zip`/`.tgz` 时，包依赖和构建产物由扩展构建流程处理，不是把 `yaml/`
直接复制到浏览器静态目录。

---

## 8. 使用检查清单

新增一个 UI 包时：

- [ ] `package.json` 的 `name` 和 `files` 正确；
- [ ] `yaml/pages/*.page.yaml` 的 `page.id` 唯一；
- [ ] 页面 `dsl` 为 `1.0`；
- [ ] `access` 明确：public、resource 或默认登录；
- [ ] 需要出现在菜单时补 `sitemap.yaml` 或 `meta.path`；
- [ ] 需要 Fragment 时放入 `yaml/fragments/`；
- [ ] 应用 `config.web.modules` 引用包名；
- [ ] 页面通过 `/api/runtime/pages/:id` 验证；
- [ ] 页面资源权限由 IAM/`pageResources` 校验；
- [ ] 样式/静态资源放在应用 `public` 或 Pactor Module 构建产物；
- [ ] 不要把服务端 YAML 放进 `public/`。

---

## 9. 当前边界

1. 本包只有服务端 YAML 资源，没有 React 客户端组件。
2. `module/package.json` 只是模块标记，不是完整 Pactor Module Pack descriptor。
3. `webComponent` 不编译 TSX，也不加载远程 JavaScript。
4. YAML 不进入浏览器静态目录，只能通过 `/api/runtime/pages/:id` 获取。
5. 样式和静态资源目前不由本包自动托管。
6. 页面经过服务端授权/过滤后以 JSON 返回，不是原始 YAML。
7. 精确 Pactor Module Pack/客户端构建契约仍以锁定的上游 starter 为准。

---

## 10. 测试

服务端页面加载和 Module 注册由：

```bash
pnpm vitest run packages/web/test
```

覆盖。

页面 DSL 合法性、重复 page id、非法 DSL、Module 注册、页面授权和 404 都在
`packages/web/test` 验证。
