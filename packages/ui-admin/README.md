# @comlino/ui-admin

`@comlino/ui-admin` 是 Admin 运营端的 **Pactor 服务端页面资源包**。

它只包含 Admin 页面 YAML，不包含 React 组件、CSS 或浏览器端 Module Runtime。

## 当前页面

| 页面 | 资源 | 数据源 |
|---|---|---|
| `comlino.admin.login` | public | — |
| `comlino.admin.operations` | `operations.tenant:list` | `/api/operations/tenants` |
| `comlino.admin.tenants` | `operations.tenant:list` | `/api/operations/tenants` |
| `comlino.admin.users` | `operations.user:list` | `/api/operations/users` |
| `comlino.admin.audit` | `operations.audit:list` | `/api/operations/audit` |
| `comlino.console.users` | `iam.user:list` | `/api/iam/users` |
| `comlino.console.iam` | `iam.role:list` | `/api/iam/roles` |
| `comlino.console.iam-grants` | `iam.role:read` | `/api/iam/roles/:id/grants` |
| `comlino.console.admin-bindings` | `admin.iam.binding:list` | `/api/iam/bindings` |
| `comlino.console.tenants` | `tenant.tenant:list` | `/api/tenants` |
| `comlino.console.audit` | `audit.operation:list` | `/api/audit/operations` |
| `comlino.console.login-audit` | `audit.login:list` | `/api/audit/logins` |
| `comlino.console.dictionaries` | `system.dictionary:list` | `/api/system/dictionaries` |
| `comlino.console.settings` | `system.setting:list` | `/api/system/settings` |

这些是**基础运营页面**：

- 运营工作台用于入口导航；
- 租户/用户/审计/IAM/字典/设置页包含表格、筛选和分页；
- 不包含完整详情、删除或审批工作流。
- 登录页是分栏形态（见下节），只做结构、校验和值上抛。

页面只使用 Pactor 原生组件，不依赖自定义 React 组件（`Login` 来自
`@pactor-app/blocks`，需在客户端注册）。

## 如何使用

应用配置：

```yaml
web:
  enabled: true
  mode: development
  resourceRoot: ./apps/admin/src/server/yaml
  publicRoot: ./apps/admin/public
  hmr: false
  modules:
    - '@comlino/ui-admin'
    - '@comlino/ui-shared'
```

`webComponent` 会解析 `@comlino/ui-admin/package.json`，扫描：

```text
<package>/yaml/
<package>/module/yaml/
```

并加载 `.page.yaml`。

### 直接传给 `webComponent`

```ts
webComponent({
  modules: [
    { id: '@comlino/ui-admin', root: 'packages/ui-admin' },
    { id: '@comlino/ui-shared', root: 'packages/ui-shared' }
  ]
})
```

### 通过扩展引用

```yaml
frontend:
  modules:
    - id: comlino.admin-ui
      package: '@comlino/ui-admin'
      targets: [admin]
```

## 登录页（分栏形态）

`comlino.admin.login` 是 Admin 运营端的整页登录页，使用 Pactor `Login` block 的
`split` 变体：左侧品牌面板（渐变背景 + 装饰，可通过 `brandPanelBackground` /
`decor` 关闭），右侧认证卡片。分栏比例由 `brandRatio` 控制（钳制 0.2–0.8），
`brandSide: right` 可整体镜像。

登录请求和跳转全部由页面 DSL 编排，组件不内置任何接口调用：

```yaml
events:
  onSubmit:
    - action: request          # POST /api/auth/login，服务端同时下发 session cookie
    - action: if               # 拿到 token 才算成功
    - action: app.reload       # 整页 reload，让 /api/sitemap 按新会话重新签发
```

接入一个 Admin 应用需要两件事：

1. 客户端注册 `Login` 组件（它在 `@pactor-app/blocks`，不在基础组件表内）：

   ```tsx
   import { SitemapApp } from '@pactor-app/app'
   import { Login } from '@pactor-app/blocks'
   // ...
   <SitemapApp components={{ ...merged.components, Login }} ... />
   ```

2. 应用 `sitemap.yaml` 增加指向本页的菜单项。Pactor 路由由菜单驱动，且全屏登录页
   不该套后台外壳，所以要指定裸布局：

   ```yaml
   menus:
     - id: login
       type: page
       pageId: comlino.admin.login
       path: /login          # 覆盖包内的 /admin/login
       title: 管理员登录
       layout: login         # 只含 PageOutlet 的裸布局
       hidden: true
   ```

> 包内默认路径是 `/admin/login`（与本包其它 `/admin/*` 页面一致），所以应用如果
> 还保留自己的 `/login` 页面也不会冲突。但**同一个 id 或同一个 path 只能声明一次**：
> 重复会让加载器在启动时抛 `Duplicate sitemap entry`。
> 应用侧布局文件（如只含 `PageOutlet` 的 `login.layout.yaml`）由应用自己提供。

## 页面如何到浏览器

```text
ui-admin/yaml/pages/*.page.yaml
        ↓
PactorResourceLoader
        ↓
WebHostService 授权
        ↓
GET /api/pages/:id
        ↓
JSON DSL
        ↓
浏览器 Pactor Runtime
```

YAML 不会作为静态文件暴露，也不会被前端直接 import。

## 常用错误页

标准 Admin 应用同时加载 `@comlino/ui-shared`，由它提供公共首页与通用错误页：

| 页面 | 用途 |
|---|---|
| `comlino.error.404` | 页面不存在 |
| `comlino.error.forbidden` | 无权限访问 |
| `comlino.error.internal` | 服务端页面加载失败 |

这些页面是 `public` 页面，用于前端在收到 404/403/500 后导航展示。
服务端不会自动重定向到这些页面；前端需要根据接口结果选择跳转。

## 和 Admin API 的关系

页面里的 `dataSource` 覆盖 Admin realm 的管理接口：

- 平台管理：`/api/iam/*`、`/api/tenants/*`、`/api/system/*`、`/api/audit/*`
- 运营管理：`/api/operations/*`

API 由 `@comlino/admin` 注册；页面资源校验和 API 资源校验是两套独立边界。
页面能打开不代表 API 一定返回数据。

## 当前边界

1. 只有服务端 YAML，没有 React/客户端 JS。
2. 页面是运营示例，不是完整后台产品。
3. 页面已带包内 sitemap；应用可扩展菜单/路径，但不能重复 id/path。
4. 样式、图片、字体不由本包托管。
5. 公共首页与错误页由 `@comlino/ui-shared` 提供，需同时加载该模块。
6. 页面访问权限和 `/api/operations/*` 权限分别校验。
