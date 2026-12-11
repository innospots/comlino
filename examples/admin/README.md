# Admin 示例

Admin 独立运营身份域示例：Admin 与 Portal 不共享用户、Token、Session 或 Auth Key。
本例包含完整的 Admin 运行壳（API + Pactor SPA）和一个可安装的 Pactor 页面包。

## 结构

```text
examples/admin/
├── apps/admin/                     # Admin 运行壳
│   ├── config/
│   │   ├── application.{dev,prod}.yaml
│   │   └── bootstrap/{roles,users}.yaml
│   ├── index.html
│   ├── vite.config.ts
│   ├── src/server/
│   │   ├── app.ts                  # createAdminExampleApp
│   │   ├── bootstrap.ts            # 环境 + 文件 bootstrap
│   │   ├── dev.ts / main.ts        # dev / production 入口
│   │   └── yaml/                   # layouts + shell 页面 + 菜单
│   ├── src/web/                    # Pactor host、HTTP adapter、样式
│   ├── dist/                       # 构建后的 server + web
│   └── test/
├── packages/demo/                  # 可安装的 Pactor 页面包
│   ├── extension.yaml              # example.admin.demo
│   ├── pactor.module.json
│   └── src/pages/                  # overview + tenants
├── config/extensions.admin.yaml + lock
├── data/ extensions/
├── package.json
└── README.md
```

app 只负责 Admin preset、配置、Pactor host 和扩展装配；业务页面在 `packages/demo`。

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-admin` | 同 |
| `server.port` | 8091 | 8091 |
| `database.driver` | sqlite | mysql |
| `web.modules` | `@comlino/ui-admin`、`@comlino/ui-shared` | 同 |
| `web.clientRoot` | `./dist/web` | 同 |
| `security.authKeyRef` | `ADMIN_AUTH_KEY` | 同 |

env：

```env
COMLINO_MASTER_KEY=...
ADMIN_AUTH_KEY=...
BOOTSTRAP_ADMIN_USERNAME=admin
BOOTSTRAP_ADMIN_PASSWORD=...
```

## 运行

```bash
cd examples/admin
pnpm setup          # 构建并安装 packages/demo 扩展
pnpm dev            # Vite middleware + Admin API：http://127.0.0.1:8091
pnpm build          # 安装扩展 + 构建 SPA/服务端到 apps/admin/dist
pnpm start          # 生产模式运行 dist
pnpm test
pnpm typecheck
```

- 登录页来自 `@comlino/ui-admin` 的 `comlino.admin.login`，应用在 sitemap 中把
  `pageId` 挂到 `/login`。
- 首页是 app shell 页面 `example-admin-home`。
- 演示页面来自 `example.admin.demo`：
  - `example.admin.demo:overview`（public）
  - `example.admin.demo:tenants`（`operations.tenant:list`）

## 启动初始化

`apps/admin/src/server/bootstrap.ts` 在启动后执行：

1. 环境变量 bootstrap：`BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD`；
2. 文件 bootstrap：`apps/admin/config/bootstrap/{roles,users}.yaml`。

两条路径都是幂等的；已有用户保留原密码。示例文件创建：

- Bootstrap fixture 用户默认关闭，密码为 `CHANGE_ME_*` 占位值；本地演示时替换强密码并
  设置 `enabled: true`。生产使用 `BOOTSTRAP_ADMIN_*` 或受控初始化流程。

生产环境请替换密码或禁用 bootstrap。

## 菜单

菜单只由应用定义：`apps/admin/src/server/yaml/sitemap.yaml`。

`@comlino/ui-admin` 是页面资源参考包，只提供 `yaml/pages/` 和页面路由，不提供菜单。

当前菜单：

- 首页
- 演示：`example.admin.demo:overview` / `:tenants`
- 运营管理：运营管理 / 租户管理 / Portal 用户 / Portal 操作审计
- 平台管理：用户账号 / 角色管理 / 角色绑定 / 租户 / 数据字典 /
  系统设置 / 操作审计 / 登录审计
- 角色详情：隐藏路由 `/iam/detail`，由角色列表的「详情」进入
- 登录页：隐藏菜单，挂到 `/login`

`apps/admin/test/pages.test.ts` 会校验 ui-admin 包内每一个页面都能在菜单中找到。

## 导航（本示例的 Rail + 二级导航）

Rail 是本示例应用的局部实现，不是框架统一的 admin 布局要求。

- 后台布局是固定三列：左侧 icon rail、中间二级导航、右侧页面内容。
  - 一级导航只显示 icon，hover 显示名称；
  - 点击一级导航直接跳到该模块的第一个页面；
  - 二级导航按 sitemap 菜单树常驻在页面中，不使用弹层/浮层；
  - 当前页面所在的二级菜单高亮，详情页也保留所属模块的二级导航。
- 会话菜单（`session.context` 的 `menus`）使用 `key/label/children`，App 用
  `apps/admin/src/web/host/app-navigation.tsx` 归一化为路由节点：
  - 叶子项使用页面路径作为菜单 key；
  - 分组项从子项计算首个可导航路由；
  - 二级菜单使用 Pactor `Menu`，一级 rail 使用 icon 按钮 + `RailTooltip`。
- 布局文件：`apps/admin/src/server/yaml/layouts/admin.layout.yaml`。
- 该导航依赖 `@pactor-app/*` 1.74.0；Vite 需要把 `@pactor-app/runtime` 等包加入
  `resolve.dedupe`，避免 UI 包与 App 包各自打包一份 runtime。

## 公共首页与登录拦截

- 首页 `example-admin-home` 是 `public` 页面，使用 `layouts/public.layout.yaml`。
- 公共布局不渲染后台导航，只提供 PageOutlet；首页自身给出「登录管理台」入口。
- 匿名用户访问受保护页面（如 `/demo/tenants`、`/users`）时，客户端 guard 会重定向到
  `/login`；首页本身不会被拦截。
- 登录成功后回到 `/`，首页根据会话显示「进入管理台」按钮。

## 页面展示与权限

- `packages/demo` 只提供 Pactor 服务端 YAML，不包含 React 或 Node 代码。
- `overview` 是 public 页面，用于验证安装扩展后菜单和页面即可展示。
- `tenants` 读取 `/api/operations/tenants`，页面和 API 独立授权；匿名访问返回 401，
  无 `operations.tenant:list` 的账号看不到菜单且直接访问被拒绝。
- 页面测试在 `apps/admin/test/pages.test.ts`，覆盖 DSL 加载、路由、菜单过滤和页级授权。

## 主要接口

```text
GET  /api/operations/tenants
GET  /api/operations/tenants/:id
POST /api/operations/tenants/:id/disable
GET  /api/operations/users
GET  /api/operations/audit
```

Swagger：`http://127.0.0.1:8091/docs`。
