# Admin 示例

Admin 独立运营身份域示例：Admin 与 Portal 不共享用户、Token、Session 或 Auth Key。
本例包含完整的 Admin 运行壳（API + Pactor SPA）和一个可安装的全栈演示扩展
（DSL 页面 + 自定义客户端组件 + mock 后端接口）。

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
│   │   ├── i18n/                   # host locale、messages、Pactor theme
│   │   └── host/                   # App / navigation / appearance settings
│   ├── dist/                       # 构建后的 server + web
│   └── test/
├── packages/demo/                  # 可安装的全栈演示扩展
│   ├── extension.yaml              # example.admin.demo（backend + frontend）
│   ├── pactor.module.json
│   ├── resource-catalog.yaml
│   ├── resources/i18n/             # 服务端 zh-CN / en-US 语言包
│   ├── src/pages/                  # overview / projects / project-detail / tenants
│   ├── src/client/                 # DemoProjectBoard / DemoProjectDetail + 样式与文案
│   └── src/server/                 # 资源贡献、组件、mock 服务与接口
├── config/extensions.admin.yaml + lock
├── data/ extensions/
├── package.json
└── README.md
```

app 只负责 Admin preset、配置、Pactor host 和扩展装配；业务页面、客户端组件和接口都在
`packages/demo`。

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-admin` | 同 |
| `server.port` | 8100 | 8100 |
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
pnpm dev            # Vite middleware + Admin API：http://127.0.0.1:8100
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
  - `example.admin.demo:projects`（`example.admin.demo.project:list`，自定义组件 + mock 接口）
  - `example.admin.demo:project-detail`（隐藏路由 `/demo/projects/:projectId`，
    `example.admin.demo.project:read`）
  - `example.admin.demo:tenants`（`operations.tenant:list`）

## 用户管理演示

平台管理 → 用户管理（`/users`）演示完整的管理员账号生命周期：

1. **新建用户**：填写用户名、显示名称、邮箱、初始密码并多选角色；创建成功后用户列表显示
   「待修改密码」。
2. **首次登录**：新用户使用初始密码登录后进入 `/change-password`，必须先设置新密码，再用新密码
   重新登录。
3. **随机重置密码**：「重置密码」弹窗留空密码提交，服务端生成 7 天有效的临时密码，结果弹窗仅
   显示一次；目标用户原会话失效，使用临时密码登录后仍强制改密并重新登录。
4. **手动重置密码**：在重置弹窗填写至少 8 位且不同于当前密码的新密码，提交后按该临时密码生效，
   同样要求用户重新登录并改密。

对应接口：`POST /api/iam/users`（`admin.iam.user:create`）与
`POST /api/iam/users/:id/reset-password`（`admin.iam.user:reset-password`，请求体可省略
`password` 表示随机生成，或传 `{ "password": "..." }` 手动设置）。

## 启动初始化

`apps/admin/src/server/bootstrap.ts` 在启动后执行：

1. 环境变量 bootstrap：`BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD`；
2. 文件 bootstrap：`apps/admin/config/bootstrap/{roles,users}.yaml`。

两条路径都是幂等的；已有用户保留原密码。新建的 Bootstrap 用户默认
`requirePasswordChange: true`，首次登录后只能进入 `/change-password` 改密，改密成功后需用
新密码重新登录；`users.yaml` 可用 `requirePasswordChange: false` 关闭（仅限受控测试/自动化）。
示例文件创建：

- Bootstrap fixture 用户默认关闭，密码为 `CHANGE_ME_*` 占位值；本地演示时替换强密码并
  设置 `enabled: true`。生产使用 `BOOTSTRAP_ADMIN_*` 或受控初始化流程。

生产环境请替换密码或禁用 bootstrap。

## 菜单

菜单只由应用定义：`apps/admin/src/server/yaml/sitemap.yaml`。

`@comlino/ui-admin` 是页面资源参考包，只提供 `yaml/pages/` 和页面路由，不提供菜单。

当前菜单：

- 首页
- 外观与主题：`/settings/appearance`（主题皮肤、明暗模式、语言）
- 演示：`example.admin.demo:overview` / `:projects` / `:tenants`
- 项目详情：隐藏路由 `/demo/projects/:projectId`
- 运营管理：运营管理 / 租户管理 / Portal 用户 / Portal 操作审计
- 平台管理：用户管理（新建用户、角色分配、密码重置）/ 角色管理 / 角色绑定 / 租户 / 数据字典 /
  系统设置 / 操作审计 / 登录审计
- 角色详情：隐藏路由 `/iam/detail`，由角色列表的「详情」进入
- 登录页：隐藏菜单，挂到 `/login`

`apps/admin/test/pages.test.ts` 会校验 ui-admin 包内每一个页面都能在菜单中找到。

## 导航（Rail + 页面内二级导航）

后台布局是固定的三列结构：左侧 icon rail、中间二级导航、右侧页面内容。

- 布局文件 `apps/admin/src/server/yaml/layouts/admin.layout.yaml` 挂载
  `AppNavigation`；该组件在 `apps/admin/src/web/host/app-navigation.tsx`。
- 一级导航只显示 icon，hover 显示名称；点击模块只切换页面内的二级导航，
  不在浮层里展示二级菜单。
- 二级导航常驻在页面左列，用户在其中选择具体页面后才导航；`Pactor Menu`
  负责分组展开、选中态和键盘操作。
- 会话菜单（`session.context` 的 `menus`）使用 `key/label/children`，`AppNavigation`
  归一化为路由节点：叶子项使用页面路径作为 key，模块项保留子级菜单。
- 当前路径由 `AppNavigation` 维护：监听 `popstate` 与 `pactor:sitemap-navigate`，
  路径变化时自动高亮所属模块与二级项。
- 该导航依赖 `@pactor-app/*` 1.76.0；主题皮肤使用 `@pactor-app/theme` 1.76.x；
  Vite 需要把 `@pactor-app/runtime` 等包加入 `resolve.dedupe`，避免 UI 包与 App 包各自
  打包一份 runtime。

## 账户菜单

Rail 底部使用 Pactor `UserMenu`，数据来自 `session.user`：

- 头像 / 姓名 / 第二行身份信息；
- 账户入口：外观与主题、用户管理、登录审计；
- 在线状态：在线 / 忙碌 / 离开，写入 `localStorage['comlino.user-status']`；
- 退出登录：带 CSRF 头调用 `POST /api/auth/logout`，清理 session 后回到 `/login`。

布局通过 `${data.session.user}` 传入用户，组件在
`apps/admin/src/web/host/app-navigation.tsx` 的 rail footer 渲染。

## 公共首页与登录拦截

- 首页 `example-admin-home` 是 `public` 页面，使用 `layouts/public.layout.yaml`。
- 公共布局不渲染后台导航，只提供 PageOutlet；首页自身给出「登录管理台」入口。
- 匿名用户访问受保护页面（如 `/demo/tenants`、`/users`）时，客户端 guard 会重定向到
  `/login`；首页本身不会被拦截。
- 登录成功后回到 `/`，首页根据会话显示「进入管理台」按钮。

## 页面展示与权限

- `packages/demo` 是一个全栈扩展：
  - `src/pages` 提供 DSL 页面；
  - `src/client` 提供 `DemoProjectBoard` / `DemoProjectDetail` 自定义组件；
  - `src/server` 提供资源贡献、组件、mock 服务与接口。
- 四个包配置文件（`extension.yaml`、`package.json`、`pactor.module.json`、
  `resource-catalog.yaml`）的用途与一致性规则见
  [`packages/demo/README.md`](packages/demo/README.md) 和
  [`docs/extension-package.md`](../../docs/extension-package.md)；可用
  `comlino extension explain packages/demo` 查看解析结果。
- `overview` 是 public 页面，用于验证安装扩展后菜单和页面即可展示。
- `projects` 使用 `/api/demo/projects` 的 mock 数据，由 `DemoProjectBoard` 渲染
  摘要、筛选和分页；`project-detail` 用路径参数 `${route.params.projectId}` 读取
  `/api/demo/projects/:projectId`。
- `tenants` 读取 `/api/operations/tenants`，页面和 API 独立授权；匿名访问返回 401，
  无 `operations.tenant:list` 的账号看不到菜单且直接访问被拒绝。
- 页面测试在 `apps/admin/test/pages.test.ts`，覆盖 DSL 加载、路由、菜单过滤和页级授权。

## 国际化

语言包分三层，文件位置与加载方式如下：

| 层 | 位置 | 加载 |
|---|---|---|
| 服务端扩展消息 | `packages/demo/resources/i18n/{zh-CN,en-US}.json` | `src/server/contributions.ts` 的 `registrar.messages('example.admin.demo', './resources/i18n')` |
| Pactor 模块客户端消息 | `packages/demo/src/client/project/project.messages.ts` | `src/client/project/index.ts` → `src/client/index.tsx` 的 `extensions.messages`，宿主 `mergeModuleExtensions` 合并 |
| App shell 文案 | `apps/admin/src/web/i18n/messages.ts` | `App.tsx` 合并 `hostMessages` 后传给 `SitemapApp messages` |

- 页面 props 用表达式 `"${t('example.admin.demo.projects.title')}"` 取词；不要直接写
  `$i18n` 对象，当前客户端运行时不会把它解析成字符串。
- 自定义组件通过 `useOptionalRenderer().context.i18n.t()`（demo 里封装为
  `useTranslate`）取词。
- 语言切换在 `/settings/appearance`：写入 `localStorage['pactor.locale']`，更新
  `document.documentElement.lang`，并通过 `comlino:locale-change` 通知 `App`；
  `SitemapApp` 的 `locale/messages` 变化会重建页面运行时。
- sitemap 菜单标题和 `page.title` 仍是字面量，不随语言切换；这是当前 DSL 的边界。

## 主题与外观

`/settings/appearance` 同时提供三组独立设置：

1. **明暗模式**：浅色 / 深色 / 跟随系统。使用 Pactor 的 `data-pactor-theme`
   契约；`system` 移除属性，由 `prefers-color-scheme` 接管。偏好存
   `localStorage['pactor.color-mode']`。
2. **主题皮肤**：使用 `@pactor-app/theme` 的 14 套预置皮肤（参考 Pactor `packages/theme`
   的 `THEMES`、`applyTheme`、`readStoredTheme`、`subscribeTheme`）。列表第一项是
   **默认主题**：不加载任何皮肤，使用 Pactor UI 基础令牌，并移除
   `data-pactor-skin` / `pactor.theme`。选择预置皮肤后写入 `data-pactor-skin` 并持久化到
   `localStorage['pactor.theme']`；刷新时仅恢复已选择的皮肤。
3. **语言**：见上一节。

实现文件：

```text
apps/admin/src/web/i18n/theme.ts    # 明暗模式
apps/admin/src/web/i18n/skin.ts     # @pactor-app/theme 集成
apps/admin/src/web/host/appearance-settings.tsx
apps/admin/src/server/yaml/pages/appearance.page.yaml
```

组件间距使用 Pactor `Card` / `Segmented` 的标准 padding 和 `gap`，皮肤列表使用
统一 12px 网格间距，不额外覆盖页面级 padding。

## 主要接口

```text
GET  /api/demo/projects
GET  /api/demo/projects/:projectId
GET  /api/operations/tenants
GET  /api/operations/tenants/:id
POST /api/operations/tenants/:id/disable
GET  /api/operations/users
GET  /api/operations/audit
```

Swagger：`http://127.0.0.1:8100/docs`。
