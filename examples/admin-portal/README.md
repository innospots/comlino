# Admin + Portal 包化模块示例

Comlino 的 monorepo 形态：**两个 realm 运行壳 + 可独立发布的业务包**。

```text
apps/portal  ──▶ @example/profile-portal ──▶ @example/profile-core
apps/admin   ──▶ @example/profile-admin  ──▶ @example/profile-core
apps/portal  ──▶ @example/workbench
```

- `apps/<realm>` 只提供整体服务框架、入口、配置、菜单、登录页、公共页面和 Pactor host。
  详见 [`apps/portal/README.md`](apps/portal/README.md) 与
  [`apps/admin/README.md`](apps/admin/README.md)。
- `packages/profile-core` 提供实体、数据库访问、domain service、迁移。
- `packages/profile-portal` / `packages/profile-admin` 各自拥有 endpoint、页面和前端，互不依赖。
- `packages/workbench` 是独立的纯 DSL 页面包。

## 快速开始

```bash
pnpm install
cp .env.example .env   # 生成 COMLINO_MASTER_KEY / PORTAL_AUTH_KEY / ADMIN_AUTH_KEY

pnpm build             # 打包 4 个包 -> 安装扩展 -> 构建两个 app
pnpm dev               # 8101 admin / 8102 portal
```

- Portal: http://127.0.0.1:8102
- Admin: http://127.0.0.1:8101 ，Swagger: http://127.0.0.1:8101/docs

两个 app 运行在同一主机不同端口，而浏览器 Cookie 不区分端口。示例分别配置
`adm_*` 与 `ptl_*` 的 `security.cookie.names`，避免登录态、CSRF 与作用域 cookie
互相覆盖；自定义部署同样按服务配置 `security.cookie.names`，省略项回退 `comlino_*` 默认值。

Admin 首次启动时，`BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD` 会创建一次
super-admin。没有内置弱密码账号。

生产使用 MySQL；两个 app 连接同一个库，生产不要开启 `createSchema`，由
`comlino db migrate` 执行一次迁移。

启动时还会执行可选的初始化文件：

```text
apps/admin/config/bootstrap/{roles.yaml,users.yaml}
apps/portal/config/bootstrap/{roles.yaml,users.yaml}
```

- Admin：平台角色 + system-scope 用户绑定；`administrator: true` 获得全部 Admin 资源；Bootstrap 新建的默认密码用户首次登录会进入 `/change-password` 强制改密，改密后需用新密码重新登录。Admin 的「平台管理 → 用户管理」支持新建运营用户（含角色分配）、随机/手动重置密码，并强制用户重新登录改密。
- Portal：用户走注册流程并创建个人 Tenant；角色在每个用户的 Tenant 内创建并绑定。
- 文件不存在时跳过；已有用户不覆盖密码；重复启动幂等。
- Bootstrap fixture 用户默认 `enabled: false`，密码为 `CHANGE_ME_*` 占位值。需要本地演示时，
  替换为强密码并把对应文件改为 `enabled: true`；生产不要启用示例账号。

## 忘记密码与注册演示

示例在两个 app 中启用了 `security.otp.enabled: true`，并内置仅用于演示的
`src/server/otp-log-listener.ts`（监听 `identity.otp.send` 事件，把验证码与密码重置链接
输出到服务端日志，前缀 `[otp-demo]`）：

- Portal 登录页 `/login` 提供「注册账号」→ `/register`（邮箱 + 验证码 + 密码，验证码从服务端日志获取）
  和「忘记密码？」→ `/forgot-password` → 日志中的 `/reset-password?email=...&code=...` 链接；
  重置成功跳转到 Portal 登录页 `/login`。
- Admin 登录页 `/login` 提供「忘记密码？」→ `/forgot-password` → 日志中的
  `/admin/reset-password?email=...&code=...` 链接；Admin 账号由超级管理员在
  「平台管理 → 用户管理」创建（填写邮箱），不提供自助注册；重置成功跳转到 Admin 登录页 `/login`。
- Admin 与 Portal 使用各自独立的重置页面（`example-admin-reset-password` 挂在 `/admin/reset-password`，
  `example-portal-reset-password` 挂在 `/reset-password`），页面文案与返回登录入口分别对应各自 realm。
- 重置成功会撤销该用户全部会话，需使用新密码重新登录。
- 生产环境请替换真实邮件/短信监听器，并关闭示例日志监听器。

## 包结构

### `@example/profile-core`

```text
packages/profile-core/
├── extension.yaml                 # example.profile.core, targets [portal, admin]
├── src/preference/
│   ├── domain/
│   │   ├── constants/             # resource codes / API paths
│   │   ├── entity/
│   │   ├── model/
│   │   ├── request/
│   │   ├── mapper/
│   │   ├── status/              # feature status-code namespace
│   │   └── store/
│   ├── repository/                # tenant repo + admin cross-tenant reader
│   ├── service/                   # preference service + admin service
│   └── index.ts
├── src/contact/                   # 同样的业务功能内分层
├── src/contract/                  # 包级身份 + 领域 contract 汇总
├── src/component.ts               # 发布 `profile` Cordis service
├── src/contributions.ts           # entities / migrations / i18n
├── migrations/{sqlite,mysql,postgresql}/
└── test/
```

core 先按业务功能划分，再在功能内放 `domain / repository / service`；`domain` 下再按
`entity / model / request / mapper / store / constants` 拆文件。示例业务功能是
`preference` 和 `contact`；真实项目可以直接替换成 `user`、`company`、`order`、
`product`，结构不变。core 不知道 HTTP、realm 或页面。
portal/admin 通过 `ctx.get('profile')` 使用它的服务。

### `@example/profile-portal`

```text
packages/profile-portal/
├── extension.yaml                 # example.profile.portal, targets [portal]
├── pactor.module.json             # id example.profile.portal, basePath /profile
├── src/server/component.ts        # inject ['api', 'profile']
├── src/server/preference/         # 业务功能：preference
│   ├── domain/{request,vo}/       # HTTP schema、请求类型、VO
│   ├── endpoint/                  # 一个 endpoint 一个文件
│   └── mapper/
├── src/server/contact/            # 业务功能：contact
├── src/server/shared/             # 跨功能认证辅助
├── src/server/resources.ts        # portal resources
├── src/pages/preference/          # preference 页面 DSL
├── src/pages/contact/             # contact 页面 DSL
├── src/client/preference/         # 组件 / props / styles / messages
├── src/client/contact/            # 组件 / props / styles / messages
└── src/client/index.tsx           # 仅聚合各业务功能的 client 扩展
```

- API：`/api/modules/example.profile.portal/preferences`、`/contacts`
- 页面：`example.profile.portal:preferences`、`:contacts`
- 资源：`example.profile.preference:*`、`example.profile.contact:*`（tenant scope）

### `@example/profile-admin`

```text
packages/profile-admin/
├── extension.yaml                 # example.profile.admin, targets [admin]
├── pactor.module.json             # id example.profile.admin, basePath /admin
├── src/server/component.ts        # inject ['api', 'profile']
├── src/server/preference/         # 业务功能：admin preference
│   ├── domain/{request,vo}/       # query/params schema、VO
│   ├── endpoint/                  # list/read 各一个文件
│   ├── mapper/
│   └── preference.constants.ts
├── src/server/shared/             # 认证辅助
├── src/server/resources.ts        # system-scope resources
├── src/pages/preference/          # 用户资料页
└── src/client/preference/         # 组件 / models / styles / messages
```

- API：`/api/operations/profiles/preferences`、`/:tenantId/:principalId`
- 页面：`example.profile.admin:preferences`
- 资源：`example.profile.admin.preference:list/read`（system scope）
- 跨租户 DB 访问在 core，admin 包只做 request/VO/access/mapper。

### `@example/workbench`

纯 DSL 模块，无 client、无后端组件；页面 `example.workbench:dashboard`。

## 扩展状态

每个 realm 有独立的期望状态和锁：

```yaml
# config/extensions.portal.yaml
example.profile.core:   { targets: { portal: true } }
example.profile.portal: { targets: { portal: true } }
example.workbench:      { targets: { portal: true } }

# config/extensions.admin.yaml
example.profile.core:  { targets: { admin: true } }
example.profile.admin: { targets: { admin: true } }
```

对应 `extensions.portal.lock.yaml` / `extensions.admin.lock.yaml`。安装脚本会分别
`plan --target portal|admin` 并 apply，生成两份锁。

## 打包与外部安装

每个包独立产出 tgz：

```bash
pnpm --filter @example/profile-core pack
pnpm --filter @example/profile-portal pack
pnpm --filter @example/profile-admin pack
pnpm --filter @example/workbench pack
```

外部工程：

```bash
# 发布前先用本地 tgz，发布后替换为包名
pnpm add -w ./example-profile-core-0.1.0.tgz
pnpm add -w ./example-profile-portal-0.1.0.tgz
comlino extension install ./example-profile-core-0.1.0.tgz --target portal
comlino extension install ./example-profile-portal-0.1.0.tgz --target portal
comlino extension plan --target portal
```

admin 使用 `--target admin` 和对应的 admin 包。安装位置放在 workspace 根，保证扩展
制品 import core 时能解析到根 `node_modules`。

## 菜单

菜单是 app 的导航配置，业务包不修改 app 源码。安装后在对应 realm 的 `sitemap.yaml`
增加引用：

```yaml
# apps/portal
- id: profile-preferences
  type: page
  pageId: 'example.profile.portal:preferences'
  resource: example.profile.preference:read

# apps/admin
- id: profile-preferences
  type: page
  pageId: 'example.profile.admin:preferences'
  resource: example.profile.admin.preference:list
```

## 发布包

构建后分别打包 admin 和 portal：

```bash
pnpm release            # 两个 realm
pnpm release:portal
pnpm release:admin
```

产物：

```text
distribution/
├── admin-portal-portal-0.1.0.tgz
└── admin-portal-admin-0.1.0.tgz
```

`distribution/` 是本地打包部署目录，已在 `.gitignore` 中忽略，不提交到仓库。

每个包是一个独立的、可解包运行的服务目录：

```text
apps/<realm>/        # 构建后的 server + web + config + shell YAML
extensions/          # 该 realm 启用的扩展制品
packages/            # 运行时需要的框架/业务包 dist
node_modules/        # vendored 依赖（含原生模块）
scripts/service.mjs  # start / stop / restart / status
release.json         # realm、端口、健康检查路径
```

解包后：

```bash
tar -xzf admin-portal-portal-0.1.0.tgz -C /opt/admin-portal-portal
cd /opt/admin-portal-portal

cp .env.example .env   # 填写密钥（生产数据库在 config/application.prod.*.yaml 配置）
./scripts/service.sh start
./scripts/service.sh status
./scripts/service.sh restart
./scripts/service.sh stop
./scripts/service.sh logs -f

# 本地用 SQLite 快速验证
COMLINO_PROFILE=dev ./scripts/service.sh start
./scripts/service.sh status --json
```

`scripts/service.sh` 是 POSIX sh 封装，可在 macOS、Linux、WSL 和 Git Bash 中使用；
脚本会自动定位 distribution 目录、检查 Node 版本，并转发到 `scripts/service.mjs`。原生
Windows 可直接运行 `node scripts/service.mjs start|stop|restart|status`。

发布包只内置运行时 node_modules（已剔除 TypeScript/Vite/Vitest/esbuild/rolldown/
React/Pactor client 等构建期依赖，并删除 sourcemap），当前 tgz 约 73MB，解包约 276MB；
其中绝大部分是 MikroORM/Fastify/Pino/数据库驱动和原生 `better-sqlite3`。生产镜像通常
会把 node_modules 作为独立层缓存；这里保留自包含是为了“解包即可运行”。

## 测试

```bash
pnpm test
pnpm typecheck
```

- `packages/profile-core/test/`：domain 规则、默认值、contract。
- `packages/profile-portal/test/`：portal 包 id、依赖 core、页面/接口契约。
- `packages/profile-admin/test/`：admin 包 id、依赖 core、system resource。
- `tests/architecture.test.ts`：core 不含 endpoint；portal/admin 不互相 import；endpoint 文件齐全。
- `tests/composition.test.ts`：app 菜单解析到包页面；包/扩展/Pactor id 一致；realm 期望状态正确。
- `apps/*/test/`：shell 页面与菜单过滤。

## 已知框架缺口

1. 模块 sitemap 的 `menus` 不生效；模块页面必须由 app `sitemap.yaml` 用全局 `pageId` 增加导航入口。
2. `web.modules` 仍可绕过扩展启停；示例不再用它声明业务包。
3. 扩展 `configuration.schema/defaults` 还没有运行时读取入口。
4. `comlino extension install` 只接受路径/归档，不接受 npm spec；示例用 tgz 路径。
