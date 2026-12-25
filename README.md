# Comlino

Comlino 是一个基于 TypeScript 的全栈组合式扩展框架。服务端以
[Cordis](https://github.com/cordiverse/cordis) 组件为唯一运行时，前端采用
Pactor 原生 Modules；应用通过装配组件和业务扩展构建，而不是 Fork 框架或把业务产品内置进核心。

本仓库是 Comlino 当前阶段的工程实现；源码与测试是行为事实，设计文档不描述未实现领域。

## 当前状态

- TypeScript strict / ESM，Node 22 LTS 基线（兼容 Node 24）。
- 当前 83 个测试文件通过、1 个跳过（502 个测试通过、2 个跳过）；MySQL/PostgreSQL 真实数据库测试需要设置环境变量，否则跳过。
- `pnpm build` 为所有 package 生成 ESM 与 `.d.ts`。
- SQLite 已完整测试；MySQL/PostgreSQL 适配器和迁移已实现，但需要真实数据库服务在 CI 中验证。
- Pactor 服务端资源加载、sitemap/pages/fragments 协议和页面授权已实现；客户端运行时属于上游锁定适配边界。
- 不支持任意在线代码热装。扩展以不可变制品安装，经 plan/apply 由受控部署步骤生效，激活方式为重启（设计 A07 / lifecycle v1）。

## 快速开始

```bash
pnpm install
pnpm test          # 502 个通过，2 个数据库方言测试按环境跳过
pnpm build         # 编译所有 package
pnpm typecheck     # 类型检查
```

最小可运行示例：

```bash
pnpm --filter @comlino/example-minimal-app dev
```

Admin + Portal 双端示例：

```bash
# Admin 示例（独立 Admin realm）
cd examples/admin
cp .env.example .env
pnpm setup
pnpm dev

# Portal 示例（另开终端；多租户/个人/workspace/project 任选）
cd examples/multi-tenant-portal
cp .env.example .env
pnpm setup
pnpm dev
```

需要同时运行 Admin 与 Portal 时使用 `examples/admin-portal`：两个 realm 共用同一物理库、
独立身份域和 Auth Key，业务模块由 `packages/` 提供。

## 框架技能

`skills/` 按阶段/功能组织 Agent 技能，保持 5 个短名称：

- `cml-design`：设计与方案；
- `cml-dev`：全部后端开发细项（应用装配、API、认证租户、数据、扩展、安全）；
- `cml-check`：统一规范、测试标准和审查门禁；
- `cml-scaffold`：脚手架与代码生成；
- `cml-page`：页面、导航、UI 与页面授权。

其他技能引用 `cml-check` 的规范与约束，不重复定义冲突规则。

入口见 [`skills/README.md`](skills/README.md) 和
[`skills/cml-check/SKILL.md`](skills/cml-check/SKILL.md)。

## 数据库结构

默认 Admin + Portal 共库结构位于 `schemas/database/`：

```text
schemas/database/
  latest/
    manifest.json
    sqlite/{ddl,dml}/
    mysql/{ddl,dml}/
    postgresql/{ddl,dml}/
  versions/
    index.json
    YYYY-MM-DD_NN-<slug>/
      manifest.json
      {sqlite,mysql,postgresql}/upgrade.sql
```

`latest/` 是全新安装的全量快照；`versions/` 是按日期与 `schemaVersion` 排列、只追加不修改的
增量升级脚本。规范详见
[数据库 Schema 版本管理](skills/cml-check/references/database-schema.md)。
SQLite latest DDL 已由 `tests/database-schema.test.ts` 实际执行验证；
校验和、版本索引与 CLI 模板同步也由测试强制。重新生成：

```bash
pnpm build
pnpm schema:generate
pnpm schema:test
```

`pnpm schema:generate` 会生成 `schemas/database/latest/`、校验 `versions/` 历史版本与
`versions/index.json`，并同步 `packages/cli/templates/database/`；`comlino create`
把同样的 DDL/DML 复制到新工程的 `database/schema/<dialect>/`。两份内容由测试强制一致。

详见 [`schemas/database/README.md`](schemas/database/README.md)。

## Package 说明

| Package | 职责 |
|---|---|
| `@comlino/base` | 纯契约：状态码、异常、`Result`、分页、Scope、身份、Predicate AST、i18n 原语、事件。不依赖 Node/ORM/Cordis。 |
| `@comlino/core` | Cordis 运行时、贡献收集、配置、Pino 日志、i18n、安全、数据库（MikroORM）、`DataRepository`/Scoped Repository、迁移、缓存、存储、调度、事件/Outbox。 |
| `@comlino/service` | 声明式 API Registry、Fastify 适配、认证/授权端口、`ScopeAccessHandler`、数据域解析、校验、异常映射、OpenAPI、SSE、CSV。 |
| `@comlino/console` | 公共平台域：Identity、IAM/授权引擎、Resource、Navigation、Dictionary、Settings、Tenant/Membership、Workspace/Project、Audit、TenantProfile。 |
| `@comlino/portal` | Portal preset：自助注册、创建租户/邀请、上下文切换、Portal 页面资源。 |
| `@comlino/admin` | Admin preset：运营身份域、受控跨租户租户/用户/审计运营接口。 |
| `@comlino/web` | Pactor 资源加载、打包模块（Manifest V1）解析、`/api/sitemap` 聚合、页级授权。 |
| `@comlino/extensions` | Manifest 校验、ZIP/TGZ 安全解包、不可变制品库、Resolver、Lock/期望状态、Plan、Activation、迁移协调、贡献加载。 |
| `@comlino/cli` | `comlino` 命令：create、generate、dev、check、doctor、db、extension、build、release、start、test。 |
| `@comlino/ui-*` | Pactor 原生服务端 Module 页面资源（shared 公共页、admin、portal），纯 YAML。 |
| `@comlino/ui-modules` | 前端模块集成工具：Vite 虚拟模块 `virtual:comlino-modules`、模块发现、`mergeModuleExtensions`、可选起始 admin 布局。根入口浏览器安全。 |

每个 package 的 `README.md` 均包含功能、导入/使用和挂载方式。

## Package 依赖关系

箭头表示 **编译期依赖方向**（`A --> B` 表示 A 依赖 B），不是运行时调用顺序。

```mermaid
flowchart TB
  subgraph L0["L0 纯契约"]
    BASE["@comlino/base"]
  end

  subgraph L1["L1 技术核心"]
    CORE["@comlino/core"]
    EXT["@comlino/extensions"]
  end

  subgraph L2["L2 服务适配"]
    SERVICE["@comlino/service"]
    WEB["@comlino/web"]
  end

  subgraph L3["L3 公共领域"]
    CONSOLE["@comlino/console"]
  end

  subgraph L4["L4 应用预设"]
    ADMIN["@comlino/admin"]
    PORTAL["@comlino/portal"]
  end

  subgraph L5["L5 开发工具"]
    CLI["@comlino/cli"]
  end

  subgraph UI["Pactor UI 资源"]
    UI_SHARED["@comlino/ui-shared"]
    UI_ADMIN["@comlino/ui-admin"]
    UI_PORTAL["@comlino/ui-portal"]
    UI_MODULES["@comlino/ui-modules"]
  end

  CORE --> BASE
  EXT --> CORE
  EXT --> BASE

  SERVICE --> CORE
  SERVICE --> BASE
  WEB --> SERVICE
  WEB --> CORE
  WEB --> BASE

  CONSOLE --> SERVICE
  CONSOLE --> CORE
  CONSOLE --> BASE

  ADMIN --> CONSOLE
  ADMIN --> WEB
  ADMIN --> SERVICE
  ADMIN --> CORE
  ADMIN --> BASE

  PORTAL --> CONSOLE
  PORTAL --> WEB
  PORTAL --> SERVICE
  PORTAL --> CORE
  PORTAL --> BASE

  CLI --> ADMIN
  CLI --> PORTAL
  CLI --> CONSOLE
  CLI --> WEB
  CLI --> SERVICE
  CLI --> EXT
  CLI --> CORE
  CLI --> BASE

  UI_ADMIN --> UI_SHARED
  UI_PORTAL --> UI_SHARED
  UI_MODULES --> EXT
```

### 直接依赖矩阵

| Package | 直接依赖 |
|---|---|
| `@comlino/base` | 无 |
| `@comlino/core` | `@comlino/base` |
| `@comlino/service` | `@comlino/base`、`@comlino/core` |
| `@comlino/console` | `@comlino/base`、`@comlino/core`、`@comlino/service` |
| `@comlino/web` | `@comlino/base`、`@comlino/core`、`@comlino/service` |
| `@comlino/extensions` | `@comlino/base`、`@comlino/core` |
| `@comlino/admin` | `@comlino/base`、`@comlino/core`、`@comlino/service`、`@comlino/console`、`@comlino/web` |
| `@comlino/portal` | `@comlino/base`、`@comlino/core`、`@comlino/service`、`@comlino/console`、`@comlino/web` |
| `@comlino/cli` | `@comlino/base`、`@comlino/core`、`@comlino/service`、`@comlino/console`、`@comlino/admin`、`@comlino/portal`、`@comlino/web`、`@comlino/extensions` |
| `@comlino/ui-shared` | 无 |
| `@comlino/ui-admin` | `@comlino/ui-shared` |
| `@comlino/ui-portal` | `@comlino/ui-shared` |
| `@comlino/ui-modules` | `@comlino/core`、`@comlino/extensions`（复用配置/制品库与期望状态读取） |

### 依赖方向约束

- **Base 零依赖**：不依赖 Node-only API、ORM、Cordis、Fastify、React。
- **Core 不依赖 Service/Console**：只依赖 Base 和外部技术库（Cordis、MikroORM、Pino 等）。
- **Service 不依赖 Console**：认证/授权/审计通过端口，Console 实现端口；Service 不能反向 import Console。
- **Console 不依赖 Admin/Portal/Web**：Admin/Portal 组合 Console；Web 通过端口读取导航/权限，不依赖 Console 包。
- **Web 不依赖 Console**：只依赖 Base/Core/Service，通过 `iam` service 端口读取有效资源码在运行时协作。菜单来自应用 `sitemap.yaml`，不读 Console 的 navigation 表。
- **Extensions 不依赖 Admin/Portal/Web/Console**：只依赖 Base/Core 的公共契约与装配端口，避免扩展反向依赖应用。
- **CLI 可以依赖全部框架包**：CLI 是编排工具，不是运行时内核；它不应被框架运行时包 import。
- **UI 包只依赖 ui-shared**：不依赖服务端实现；通过 `config.web.modules` 或扩展 `frontend.modules` 由 Web 资源加载器装配。
- **ui-modules 依赖 core/extensions，但不反向**：构建期工具复用配置、制品库与期望状态读取；根入口不导入任何 Node/制品代码，可被浏览器代码 import。
- **Examples/tests 可以依赖全部包**：用于端到端验证，不参与框架发布依赖。

### 运行时关系与编译依赖的区别

- Cordis 是 Core/Service/Console/Web/Admin/Portal 的运行时基础，但上图只画 Comlino package 之间的依赖；Cordis 作为外部 peer 不展开。
- Fastify 由 `@comlino/service` 封装，业务包不直接依赖 Fastify。
- MikroORM 由 `@comlino/core/database` 封装，业务包只依赖实体/Repository 契约。
- `@comlino/ui-*` 是 Pactor 服务端资源包，不是服务端运行库；应用通过配置/Manifest 引用，不通过 `import` 进入 server 代码。
- 扩展编译产物只依赖公开 package subpath，不引用框架 `src` 或其他扩展私有目录。

## Monorepo 结构

```text
packages/            框架 package
examples/
  README.md          场景索引
  minimal/           仅 Cordis 的可运行示例
  admin/             Admin-only 运营示例
  admin-portal/      Admin + Portal 双 realm 模块化示例
  multi-tenant-portal/ 多租户 + workspace + project 示例
  workspace-portal/  固定 tenant + workspace 示例
  project-portal/    固定 tenant + workspace + project 示例
schemas/             JSON Schema + 默认数据库 DDL/DML
tests/               跨 package 集成测试
docs/                设计基线 + 实现说明
scripts/ skills/
```

## 应用运行时

`ComlinoApplication` 的职责、生命周期、组件定义与整合方式见
[`docs/application-runtime.md`](docs/application-runtime.md)；
概念区别与整合实践见 [`docs/concepts-and-composition.md`](docs/concepts-and-composition.md)。
扩展包四份配置文件（`extension.yaml`、`package.json`、`pactor.module.json`、
`resource-catalog.yaml`）的契约见 [`docs/extension-package.md`](docs/extension-package.md)。

## 插件 / 扩展体系

扩展路径被拆成可审计的独立阶段：

```text
来源           校验                   存储                         解析
ZIP/TGZ/Git ─► Manifest + 路径 ─► extensions/<id>/<ver>/ ─► SemVer + target +
npm/local       + 配置 Schema       <sha256>/（不可变）          database + 环检测
                                                                     │
                                                                     ▼
运行时 ◄── 激活 ◄── 迁移 ◄── APPLY ◄────────────────────────────── PLAN
加载 dist/*.js  状态机   单次迁移任务   更新 lock                 只输出动作
```

关键保证：

- Manifest 同时经过 `schemas/config/extension.schema.json` 结构校验和语义校验（路径穿越、SemVer、targets、文件存在、配置默认值、生命周期、禁止远程 JS）。
- 归档拒绝绝对路径、`..`、符号链接、特殊文件、过多文件、过大尺寸和异常压缩比。
- 制品不可变（`id/version/digest`），使用 SHA-256 integrity manifest；可选 Ed25519 签名，信任根来自应用外部。
- 依赖解析支持必需/可选依赖、环检测、每应用一个版本、target 和数据库兼容性。
- `plan` 无副作用；`apply` 重新校验 plan 过期时间和 artifact digest，只能由受控部署任务执行，不能由 HTTP 请求直接执行。
- 激活按 application/target 维护
  `DISABLED → PENDING → STARTING → ACTIVE → DRAINING → FAILED`；存在活跃反向依赖时默认拒绝停用，除非显式 cascade。
- 卸载只删除代码制品，保留业务数据。
- 扩展不需要修改应用 `main.ts` 来加路由、菜单、权限或 YAML；贡献在启动前收集。

### 编写扩展

```bash
comlino generate extension customer --type fullstack
comlino extension validate modules/customer
comlino extension pack modules/customer --format zip
comlino extension install ./modules/customer/dist/example.customer-0.1.0.zip
comlino extension enable example.customer --target portal
comlino extension plan --out plan.json
comlino extension apply plan.json
```

典型目录：

```text
customer/
  extension.yaml
  package.json
  dist/contributions.js     # 纯声明收集
  dist/component.js         # Cordis 运行时组件
  module/yaml/pages/        # Pactor 原生服务端页面
  migrations/{sqlite,mysql,postgresql}/
  config/{schema.json,defaults.yaml}
```

`dist/contributions.js` 在启动前执行，禁止连接数据库、启动定时器或产生外部副作用：

```ts
export function contribute(registrar) {
  registrar.resources([
    { code: 'crm.customer:list', labelKey: 'crm.customer.list', scope: 'tenant', targets: ['portal'] }
  ])
  registrar.migrations('./migrations')
  registrar.navigation([
    { code: 'crm.customer', labelKey: 'crm.nav.customer', path: '/customers', resource: 'crm.customer:list' }
  ])
}
```

`dist/component.js` 通过公开注册入口注册服务/路由：

```js
function component(ctx) {
  const api = ctx.get('api')
  api.register({
    id: 'crm.customer.list',
    method: 'GET',
    path: '/api/crm/customers',
    access: { type: 'resource', resource: 'crm.customer:list', scope: 'tenant' },
    handler: (request) => ctx.get('customers').page(request.authorization, request.query)
  })
}
component.inject = ['api']
export default component
```

## 安全与授权不变量

- 每个业务 API 必须显式声明 `public / authenticated / resource / service / internal`；未声明路由会导致启动失败。
- 数据域永远不信任客户端：浏览器 session 表保存当前 tenant/workspace/project 与 `scope_version`，cookie 只是显示镜像，URL query 参数被忽略；租户/空间/项目业务路由声明 `dataScope`，由 `ScopeAccessHandler` 在资源授权前校验归属并签发带 brand 的 `VerifiedDataScope`。跨租户、非成员或不属于父子链的目标返回 404/403。
- 实体继承关系决定数据域列（tenant/workspace/project/global）；`DataRepository` 按 `VerifiedDataScope` 自动加条件并填充归属字段，调用方过滤条件只能 AND；全局表通过 `globalRepository` 显式过滤，IAM 不再生成租户行谓词。跨范围系统访问只允许 `runAsSystem({ reason, actor })` 并写审计。
- 字段策略执行 `omit / mask / read`；SECRET 字段默认始终 omit。
- Session 只存键控摘要，密码使用 Argon2id；Secret 使用带 AAD 和版本号的 AES-256-GCM envelope。
- 审计按 `eventId` 幂等；HTTP 访问/安全审计与技术日志分离；关键操作可在审计失败时 fail closed。
- Admin 和 Portal 使用独立身份域、Token 和 Auth Key，共享同一物理数据库；Admin 不通过 Portal HTTP 访问数据。

## 实现说明

测试矩阵、运行时强制不变量和有意保留的上游适配边界见
[`docs/IMPLEMENTATION.md`](docs/IMPLEMENTATION.md)。

## 设计映射

| 设计文档 | 实现位置 |
|---|---|
| 01 总体架构 | `packages/{base,core,service,console,admin,portal,web,extensions,cli}` |
| 02 工程规范 | pnpm workspace、strict ESM、subpath exports |
| 03 Cordis 运行时 | `core/runtime/application.ts`、`contributions.ts`、`readiness.ts` |
| 04 扩展包 | `extensions/manifest`、`extensions/store`、`extensions/contributions` |
| 05 生命周期 | `extensions/resolve`、`plan`、`activate`、`lifecycle`、`migration` |
| 06 Base 契约 | `packages/base/src/*` |
| 07 Core 能力 | `core/{config,logging,i18n,security,cache,storage,scheduler,events,database}` |
| 08 持久化 | `core/database/{entity,repository,service,migration}` |
| 09 授权 | `console/iam`、session 数据域、`DataRepository`/Scoped Repository、`service/security` 端口 |
| 10 Service API | `service/{api,http,validation,exception,openapi,stream,transfer}` |
| 11 日志/审计 | `core/logging`、`console/audit`、HTTP Audit Port |
| 12 数据保护 | `core/security/{crypto,secrets,password,tokens,masking}` |
| 13 Console 域 | `console/{identity,iam,navigation,dictionary,settings,tenant,workspace,project,audit}` |
| 14 Admin/Portal | `packages/{admin,portal}` presets |
| 15 Pactor Web | `web/{pactor,host,vite}`、服务端 YAML 加载、页级授权 |
| 16 CLI/脚手架 | `packages/cli` |
| 17 最佳示例 | `examples/admin`、`examples/admin-portal`、`examples/{multi-tenant,workspace,project}-portal` |
| 18 测试/路线图 | Vitest + `tests/plugin-integration.test.ts` |
| 19 发布部署 | 不可变构建、plan/apply、迁移任务 |
| 20 参考资料 | 上游 API 隔离在适配层 |

## 测试

```bash
pnpm test
pnpm vitest run packages/core/test
pnpm vitest run packages/console/test
pnpm vitest run packages/extensions/test
pnpm vitest run tests/plugin-integration.test.ts
```

覆盖重点包括负例：跨租户访问、未授权 handler、重复贡献、路径穿越、密文/完整性篡改、依赖环、plan 不可变、激活失败/排空、邀请重放、软删除/乐观锁。

## 已知边界

- MySQL/PostgreSQL 的 SQL 生成和适配器已实现；真实服务集成必须在 CI 中执行（设计 G0/G2 矩阵）。
- Pactor Module Pack 的精确格式取决于锁定的上游 starter；`web` 实现 sitemap/pages/fragments 资源，不另造 DSL。
- Vite middleware/HMR 和生产静态托管属于适配工作；当前测试覆盖资源加载、SPA/static 和页面授权。
- Extension 的 Git/npm 获取已实现固定 ref、禁止 lifecycle scripts 和 host allowlist；生产构建必须在 CI 中执行。
- 按设计不包含在线代码热加载、分布式工作流引擎、知识引擎或 Agent 沙箱。

## License

MIT（框架）。发布前需要重新审计依赖许可证。
