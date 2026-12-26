# @comlino/ui-admin

`@comlino/ui-admin` 是 Admin 运营端的 **Pactor 服务端页面资源包**。

它只包含 Admin 页面 YAML，不包含 React 组件、CSS 或浏览器端 Module Runtime。

## 当前页面

| 页面 | 资源 | 数据源 |
|---|---|---|
| `comlino.admin.login` | public | — |
| `comlino.admin.change-password` | public | — |
| `comlino.admin.operations` | `operations.tenant:list` | `/api/operations/tenants` |
| `comlino.admin.tenants` | `operations.tenant:list` | `/api/operations/tenants` |
| `comlino.admin.users` | `operations.user:list` | `/api/operations/users` |
| `comlino.admin.audit` | `operations.audit:list` | `/api/operations/audit` |
| `comlino.console.users` | `iam.user:list` | 用户管理：`GET/POST /api/iam/users`、`GET /api/iam/roles/options`、`POST /api/iam/users/:id/reset-password` |
| `comlino.console.iam` | `iam.role:list` | `/api/iam/roles` |
| `comlino.console.iam-detail` | `iam.role:read` | `/api/iam/roles/:id`、`/grants`、`/bindings` |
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
- 登录页是背景形态（见下节），只做结构、校验和值上抛。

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

## 用户管理页（创建 / 角色分配 / 重置密码）

`comlino.console.users`（页面标题「用户管理」）提供管理员账号管理：

- 列表展示用户名、显示名称、邮箱、用户类型、Realm、状态与密码状态（待修改密码/正常）。
- 「新建用户」调用 `POST /api/iam/users`，填写用户名、显示名称、邮箱、可选用户类型（留空默认 `opt`）、可选 Realm、初始密码并通过
  `MultiSelect` 分配一个或多个角色；创建后用户首次登录强制进入改密页。
- 「重置密码」调用 `POST /api/iam/users/:id/reset-password`：留空密码时随机生成 7 天有效的
  临时密码并在结果弹窗中仅显示一次；填写密码则按手动设置的临时密码生效（至少 8 位且不能与
  当前密码相同）。重置会吊销目标用户全部会话，用户必须使用重置密码重新登录并完成改密。
- 页面同时依赖 `GET /api/iam/roles/options` 获取角色选项；按钮的 `access.requests` 会按
  `POST /api/iam/users` 与角色读取资源独立裁剪。

## 修改密码页（强制改密）

`comlino.admin.change-password` 是 public 的强制改密页（只有表单，没有业务数据），
`POST /api/auth/password` 仍由服务端受限会话与 CSRF 校验保护。首次使用默认密码、
管理员重置密码或临时密码过期时，登录页会跳到 `/change-password` 并提示用户设置新密码；
修改成功后服务端吊销全部会话、清除 cookie，页面回到 `/login`，必须使用新密码重新登录。

应用需要在 `sitemap.yaml` 增加隐藏菜单（layout 使用裸登录布局），并确保壳层在受限
会话访问其他路径或收到 `AUTH.PASSWORD_CHANGE_REQUIRED` 时跳转到该路径：

```yaml
menus:
  - id: change-password
    type: page
    pageId: comlino.admin.change-password
    path: /change-password
    title: 修改密码
    layout: login
    hidden: true
```

`web.passwordChangePageId` 可覆盖服务端保留在受限 sitemap 中的改密页 id，默认
`comlino.admin.change-password`。

## 登录页（背景形态）

`comlino.admin.login` 是 Admin 运营端的整页登录页，使用 Pactor `Login` block 的
`backdrop` 变体：渐变品牌背景 + 悬浮认证卡，左侧品牌区、右侧认证卡。
`decor` 控制背景装饰，`brandSide: right` 可整体镜像。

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
3. 包内 sitemap 只声明页面路由，不声明菜单；导航由应用 sitemap 负责。
4. 样式、图片、字体不由本包托管。
5. 公共首页与错误页由 `@comlino/ui-shared` 提供，需同时加载该模块。
6. 页面访问权限和 `/api/operations/*` 权限分别校验。


## 忘记密码入口

`comlino.admin.login` 使用 Pactor `Login` block，可配置 `forgotLink` 并监听
`onForgotClick`。包内默认事件只提示联系管理员；应用可覆盖 `onForgotClick` 跳转到自己的
忘记密码页面，或在应用 sitemap 中用自己的登录页替换本页（`examples/admin-portal` 即采用
后者，登录页跳转 `/forgot-password`，重置页挂在 `/admin/reset-password`）。
重置密码、联系方式绑定等接口见 `packages/admin/README.md`；本包不内置重置密码页面。
