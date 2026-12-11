# @comlino/ui-shared

`@comlino/ui-shared` 是 Comlino 公共 UI 的 **Pactor 服务端页面资源包**。

它承载所有 realm 共用的页面，目前包括：

| 页面 | 用途 | 访问 |
|---|---|---|
| `console.home` | 通用首页占位页 | `console.home:read`（由 Console preset 映射） |
| `comlino.error.404` | 页面不存在 | `public` |
| `comlino.error.forbidden` | 无权限访问 | `public` |
| `comlino.error.internal` | 服务端页面加载失败 | `public` |

它**不包含** React 客户端代码、CSS、静态资源或浏览器端 Pactor Runtime。

> UI 包里的 YAML 不是前端 import 的模块，而是服务端资源；浏览器拿到的是经服务端
> 加载、过滤、授权后返回的 JSON DSL。

## 1. 目录

```text
packages/ui-shared/
  package.json
  module/package.json
  yaml/
    pages/
      console-home.page.yaml
      error-404.page.yaml
      error-forbidden.page.yaml
      error-internal.page.yaml
    sitemap.yaml
```

`module/package.json` 只是 Pactor Module 标记；`webComponent` 加载服务端 YAML 时使用
包根目录和 YAML 约定，不依赖这里的运行时字段。

## 2. 数据流

```text
ui-shared/yaml/pages/*.page.yaml
        ↓
PactorResourceLoader（服务端）
        ↓
WebHostService 授权 / 页面过滤 / Fragment 解析
        ↓
GET /api/pages/:id
        ↓
JSON DSL
        ↓
浏览器 Pactor Runtime 渲染
```

- YAML 不会被打进浏览器 bundle，也不会放在静态目录直接下载。
- 前端不直接 import `@comlino/ui-shared/yaml/...`。
- 页面是否可见由服务端页面授权和接口权限决定。

## 3. 加载方式

应用配置：

```yaml
web:
  modules:
    - '@comlino/ui-shared'
    - '@comlino/ui-admin'   # 或 @comlino/ui-portal
```

Console preset 也会在启动时贡献 `comlino.shared-ui` 模块，因此安装框架 preset 后无需
手工编辑应用 `main.ts`。`webComponent` 会解析包根并扫描：

```text
<package>/yaml/
<package>/module/yaml/
```

### 直接传给 `webComponent`

```ts
webComponent({
  modules: [
    { id: '@comlino/ui-shared', root: 'packages/ui-shared' }
  ]
})
```

### 通过扩展引用

```yaml
frontend:
  modules:
    - id: comlino.shared-ui
      package: '@comlino/ui-shared'
      targets: [admin, portal]
```

## 4. 页面访问

- 错误页显式声明 `access: { type: public }`，匿名用户也能在 shell 内看到 404/403/500。
- `console.home` 的页面资源由 Console preset 的 page contribution 映射为
  `console.home:read`；页面本身不重复声明 `access`，避免 Admin/Portal 的资源别名分叉。
- 菜单和 sitemap 过滤不是授权；`/api/pages/:id` 会独立重新授权。
- 页面数据源调用的 API 仍然独立执行认证、资源、scope 和租户校验。

## 5. Sitemap

`yaml/sitemap.yaml` 只登记错误页路由：

```yaml
pages:
  - id: comlino.error.404
    path: /404
    title: 页面不存在
  - id: comlino.error.forbidden
    path: /403
    title: 无权访问
  - id: comlino.error.internal
    path: /500
    title: 系统错误
```

错误页要可导航时，应用需在自己的 `sitemap.yaml` 中为
`comlino.error.404/forbidden/internal` 添加 `hidden: true` 菜单项。`console.home`
不写进 sitemap，避免与应用自己的 `/` 首页冲突；应用菜单通过
`pageId: console.home` 引用它。

通过 `webComponent` 注册 UI 包时，`registerModule()` 会加载包内
`sitemap.yaml` / `yaml/sitemap.yaml` / `module/yaml/sitemap.yaml` 的页面路由；
包内 `menus` 会被忽略。菜单只在应用 sitemap 定义，重复 id 或 path 会报错。

## 6. 打包

```bash
pnpm --filter @comlino/ui-shared pack
```

`files` 只包含 `module/` 和 `yaml/`。发布包不需要客户端构建产物，也不包含任何远程
JS 或动态模块地址。

## 7. 测试

```bash
pnpm vitest run packages/web/test
pnpm vitest run tests/page-api-alignment.test.ts
```

页面 DSL、页面授权、sitemap 合并和错误页路由由 `packages/web/test` 覆盖。
