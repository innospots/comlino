# Admin + Portal 包化模块设计

> 历史设计记录：本文中的路径、端点和示例可能已被当前实现取代。
> 当前行为以源码、测试、根 README、AGENTS 与 skills 为准。

- 日期：2026-12-09
- 状态：已实施
- 范围：`examples/admin-portal`（由 `examples/personal-portal` 重命名）
- 取代：`2026-12-08-comlino-pactor-module-integration-design.md` 的单 realm 方案

## 1. 目标

把示例工程重建为“运行壳 + 可独立发布的业务包”：

```text
apps/portal  ──依赖──▶  @example/profile-portal ──依赖──▶  @example/profile-core
apps/admin   ──依赖──▶  @example/profile-admin  ──依赖──▶  @example/profile-core
apps/portal  ──依赖──▶  @example/workbench
```

- `apps/<realm>`：整体服务框架、进程入口、配置、菜单、登录页、公共页面、Pactor host。
- `packages/profile-core`：领域实体、数据库访问、domain service、迁移。跨 realm 复用。
- `packages/profile-portal`：portal 专属 endpoint、service 适配、页面 DSL、前端组件。
- `packages/profile-admin`：admin 专属 endpoint、service 适配、页面 DSL、前端组件。
- `packages/workbench`：纯 DSL 模块，独立发布。

portal/admin 在**包层面**分开，不是同一个模块内部按目录分 realm。每个包都可以独立
打包、发布、被外部工程安装。

## 2. 目录

```text
admin-portal/
├── apps/
│   ├── portal/
│   │   ├── config/application.{dev,prod}.yaml
│   │   ├── src/server/{app,dev,main}.ts
│   │   ├── src/server/yaml/{sitemap.yaml,layouts/,pages/}
│   │   ├── src/web/{main.tsx,host/}
│   │   └── test/
│   └── admin/
│       └── ... 同上，admin realm
├── packages/
│   ├── profile-core/               # @example/profile-core
│   │   ├── extension.yaml          # example.profile.core, targets [portal, admin]
│   │   ├── src/preference/{domain/{entity,model,request,mapper,store,constants},repository,service}/
│   │   ├── src/contact/{domain/{entity,model,request,mapper,store,constants},repository,service}/
│   │   ├── src/component.ts        # 提供 `profile` Cordis service
│   │   ├── src/contributions.ts    # entities / migrations / i18n
│   │   ├── src/contract/           # 包级 identity + 领域 contract 汇总
│   │   ├── migrations/
│   │   └── test/
│   ├── profile-portal/             # @example/profile-portal
│   │   ├── extension.yaml          # example.profile.portal, targets [portal]
│   │   ├── pactor.module.json      # id example.profile.portal
│   │   ├── src/server/<feature>/{domain/{request,vo},endpoint,mapper}/
│   │   ├── src/server/component.ts
│   │   ├── src/pages/<feature>/
│   │   ├── src/client/<feature>/
│   │   └── test/
│   ├── profile-admin/              # @example/profile-admin
│   │   ├── extension.yaml          # example.profile.admin, targets [admin]
│   │   ├── pactor.module.json      # id example.profile.admin
│   │   ├── src/server/<feature>/{domain/{request,vo},endpoint,mapper}/
│   │   ├── src/server/component.ts
│   │   ├── src/pages/<feature>/
│   │   ├── src/client/<feature>/
│   │   └── test/
│   └── workbench/                  # @example/workbench
│       ├── extension.yaml          # example.workbench, targets [portal]
│       ├── pactor.module.json
│       └── src/pages/
├── config/
│   ├── extensions.portal.yaml
│   ├── extensions.portal.lock.yaml
│   ├── extensions.admin.yaml
│   └── extensions.admin.lock.yaml
├── data/application.db             # 两个 app 共享
├── scripts/{pack-module,install-extensions,dev}.mjs
└── tests/{composition,architecture}.test.ts
```

## 3. 依赖方向

```text
profile-core                 # entity / DB / domain service
   ▲              ▲
   │              │
profile-portal  profile-admin
   ▲              ▲
   │              │
apps/portal     apps/admin
```

- core 不知道 HTTP、realm、页面。
- portal/admin 只依赖 core 的领域类型和 `profile` service，不直接访问数据库。
- portal 和 admin 不互相 import。
- apps 不 import 业务包源码；只通过扩展安装和 `sitemap.yaml` 页面 id 引用。
- workbench 不依赖 core，只是一个 Pactor 页面包。

## 4. core 的职责

`@example/profile-core` 先按业务领域（`preference` / `contact`）划分，每个领域内部再
放 entity / model / request / mapper / store / repository / service / contract。真实项目可
替换为 `user`、`company`、`order`、`product` 等领域。

- `PreferenceEntity`、`ContactEntity`，共享表 `profile_preference` / `profile_contact`。
- `PreferenceRepository`、`ContactRepository`：tenant-scoped，供 portal 使用。
- `PreferenceAdminRepository`、`ProfileAdminService`：system-scope 跨租户只读，供 admin 使用。
- `PreferenceService`、`ContactService`：默认值、规范化、读写。
- 迁移、领域 i18n、配置 schema/defaults。
- 组件发布一个 Cordis service：

```ts
ctx.get('profile') // ProfileServices { preference, contact, admin }
```

core 的 `component.ts`：

```ts
export default function component(context) {
  const db = context.get('database')
  return context.provide('profile', {
    preference: new PreferenceService(new PreferenceRepository(db)),
    contact: new ContactService(new ContactRepository(db)),
    admin: new ProfileAdminService(new PreferenceAdminRepository(db))
  })
}
component.inject = ['database']
component.provide = ['profile'] // 供 Cordis 依赖排序
```

## 5. portal / admin 的职责

### profile-portal

- `component.ts`：`inject: ['api', 'profile']`，只注册 portal endpoint。
- endpoint：`GET/PUT /api/modules/example.profile.portal/preferences`、`/contacts`。
- 页面：`example.profile.portal:preferences`、`:contacts`。
- 前端：`ProfileCard`、`ContactCard`。
- 资源：`example.profile.preference:read/update`、`example.profile.contact:read/update`，tenant scope。

### profile-admin

- `component.ts`：`inject: ['api', 'profile']`，只注册 admin endpoint。
- endpoint：`GET /api/operations/profiles/preferences`、`/:tenantId/:principalId`。
- 页面：`example.profile.admin:preferences`。
- 前端：`AdminPreferenceTable`。
- 资源：`example.profile.admin.preference:list/read`，system scope。
- 跨租户 DB 访问在 core，admin 包只做 request/VO/access/mapper。

### workbench

- 纯 DSL，无 client、无后端。
- 页面 `example.workbench:dashboard`，登录即可访问。

## 6. 扩展声明

core：

```yaml
id: example.profile.core
targets: [portal, admin]
backend:
  contributions: ./dist/contributions.js
  components:
    shared: ./dist/component.js
```

portal：

```yaml
id: example.profile.portal
targets: [portal]
dependencies:
  extensions:
    example.profile.core: ^0.1.0
backend:
  contributions: ./dist/server/contributions.js
  components:
    portal: ./dist/server/component.js
frontend:
  modules:
    - id: example.profile.portal
      package: '@example/profile-portal'
      targets: [portal]
```

admin 结构相同，id 为 `example.profile.admin`，target 为 `admin`。

每个 realm 有自己的期望状态和锁：

```yaml
# config/extensions.portal.yaml
example.profile.core: { targets: { portal: true } }
example.profile.portal: { targets: { portal: true } }
example.workbench: { targets: { portal: true } }

# config/extensions.admin.yaml
example.profile.core: { targets: { admin: true } }
example.profile.admin: { targets: { admin: true } }
```

锁分别是 `extensions.portal.lock.yaml` / `extensions.admin.lock.yaml`。

## 7. 打包与安装

每个包是独立 npm 包 + 独立扩展制品：

```bash
pnpm --filter @example/profile-core pack
pnpm --filter @example/profile-portal pack
pnpm --filter @example/profile-admin pack
pnpm --filter @example/workbench pack
```

`scripts/pack-module.mjs` 会：

- 运行 build；
- 把 `catalog:` 解析成具体版本；
- 移除 `link:` devDependencies 和 workspace scripts；
- 产出可被外部 `npm` / `pnpm` 使用的 tgz。

外部安装：

```bash
pnpm add -w ./example-profile-core-0.1.0.tgz
pnpm add -w ./example-profile-portal-0.1.0.tgz
comlino extension install ./example-profile-core-0.1.0.tgz --target portal
comlino extension install ./example-profile-portal-0.1.0.tgz --target portal
comlino extension plan --target portal
```

admin 同理，使用 `--target admin`。安装位置必须在扩展制品库的祖先 `node_modules`
下（示例用 workspace 根），这样 portal/admin 制品 import core 时能解析依赖。

## 8. 框架改动

实施过程中补齐了以下最小能力：

1. `@comlino/admin` 增加 `static` / `assets` / `middleware` / `csp`，admin realm 可托管 Pactor SPA。
2. `databaseComponent.createSchema` 使用 `schema.update({ dropTables: false })`，共享库时不会删掉其他 realm 的表。
3. `@fastify/static` 在 `spa: true` 时用配置的 index 响应 `/`。
4. `PactorResourceLoader.clientModules()`：纯 DSL 模块不参与 client bundle 指纹。
5. CLI 支持 `extension install|plan --target admin|portal|standalone`，并让 installer 选择对应
   `apps/<realm>/config` 的期望状态和锁。
6. `@comlino/ui-modules/vite` 把 `workspaceRoot` / `extensionsFile` / `storeRoot` 透传给发现逻辑。
7. CLI 兼容版本从写死的 `1.0.0` 改为 `CLI_VERSION`。
8. 扩展 core 组件需要静态 `provide`，让 portal/admin 的 `inject: ['profile']` 能被依赖排序识别。

## 9. 启动初始化

两个 app 支持可选的启动初始化文件：

```text
apps/<realm>/config/bootstrap/roles.yaml
apps/<realm>/config/bootstrap/users.yaml
```

由 `@comlino/admin` 的 `bootstrapAdmin()` 和 `@comlino/portal` 的
`bootstrapPortal()` 在 `app.start()` 之后执行。文件不存在则跳过。

- Admin：角色为 system role；`administrator: true` 授予全部 Admin target 资源；
  用户在 system scope 绑定角色。保留 `BOOTSTRAP_ADMIN_*` 环境变量初始化。
- Portal：用户通过正常注册流程创建，触发个人 Tenant/TenantProfile provision；
  Portal 角色是 tenant-scoped，在每个用户的 Tenant 内创建并绑定。
- 幂等：已有角色/用户/绑定不重复创建；已有用户不覆盖密码。
- 角色的 `resources` 直接使用 Comlino 扁平 resource code；未知 code 跳过并记录 warning。

## 10. 发布包与运行脚本

`pnpm release` 先执行完整构建，再分别生成：

```text
release/admin-portal-portal-0.1.0.tgz
release/admin-portal-admin-0.1.0.tgz
```

每个包包含：

- `apps/<realm>/dist/{server,web}`、config、shell YAML、public；
- 该 realm 锁文件对应的 extension artifacts；
- 运行时需要的框架/业务包 `dist`；
- vendored `node_modules`（含原生模块）；
- `scripts/service.mjs` 与 `release.json`。

解包后：

```bash
./scripts/service.sh start
./scripts/service.sh status [--json]
./scripts/service.sh restart
./scripts/service.sh stop
./scripts/service.sh logs -f
```

`scripts/service.sh` 是 POSIX sh 封装，兼容 macOS/Linux/WSL/Git Bash；定位 release
根目录、检查 Node 版本后转发到 `service.mjs`。`service.mjs` 按 `release.json` 的
`appDir`/`port`/`healthPath` 启动 `dist/server/main.js`，PID 写入
`.run/<realm>.pid`，日志写入 `logs/<realm>.log`。默认 `COMLINO_PROFILE=prod`；本地
验证可显式使用 `COMLINO_PROFILE=dev`（SQLite）。

发布包只保留运行时 node_modules：打包脚本剔除 TypeScript/Vite/Vitest/esbuild/rolldown/
React/Pactor client 等构建期依赖和 sourcemap。当前 tgz 约 73MB，解包约 276MB；剩余
体积主要是 MikroORM/Fastify/Pino、数据库驱动和原生 `better-sqlite3`。

## 11. 验收

```bash
cd examples/admin-portal
pnpm install
pnpm build
pnpm test
pnpm typecheck
pnpm dev
```

已验证：

- portal `/api/sitemap` 包含 `example.profile.portal:*` 和 `example.workbench:dashboard`；
- portal 读写 profile 接口成功；
- admin `/api/sitemap` 只包含 `example.profile.admin:preferences`；
- admin 跨租户读取 portal 写入的 preference；
- 两个 `/health/ready` 均为 ready；
- 框架根测试通过。

## 12. 已知框架缺口

1. `WebHostService.mergedSitemap()` 仍只读应用 sitemap；模块菜单需要 app 增加引用。
2. `web.modules` 仍可绕过扩展启停；示例已不使用它声明业务包。
3. 扩展 `configuration.schema/defaults` 尚无运行时读取入口。
4. 一个 Pactor 模块只对应一个 basePath；portal/admin 已拆成两个 Pactor 包，后续 UI 分叉不会互相影响。