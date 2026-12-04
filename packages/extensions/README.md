# @comlino/extensions

Comlino 扩展（插件）交付、安装、解析、计划和激活系统。

目标：业务扩展可以在独立 Git 仓库/包中开发，以不可变制品安装到多个应用，
**不修改应用主工程**即可增加 API、资源、菜单、页面、迁移和前端 Module。

设计基线见 `docs/comlino-design-v1/docs/04-extension-package.md` 和
`docs/comlino-design-v1/docs/05-extension-lifecycle.md`。

## 1. 设计理念

### 1.1 扩展是发布物，不是主工程里的 import

应用不直接 `import` 扩展源码，也不在 `main.ts` 手工注册扩展路由。扩展以标准包发布，
应用启动时根据：

```text
extensions.yaml + 已安装 immutable artifacts
```

解析、加载 contribution source 和 Cordis component；部署控制器负责保证启动版本与
`extensions.lock.yaml` 的已批准图一致。贡献在启动前冻结，运行期不新增实体、路由或资源。

### 1.2 安装、期望、锁定、运行是四种状态

不能用一个字段同时表示“文件已经存在”“运维希望启用”“部署已经批准”“进程正在运行”。

| 状态 | 事实来源 | 说明 |
|---|---|---|
| 已获取/已安装 | `extensions/<id>/<version>/<sha256>/` | 不可变制品目录 |
| 期望状态 | `config/extensions.yaml` | 运维希望安装的版本和 targets |
| 锁定状态 | `config/extensions.lock.yaml` | 已经过 plan/apply 的解析图、digest 和 source |
| 运行状态 | `ActivationManager` / 健康报告 | ACTIVE、FAILED、DRAINING 等 |

### 1.3 先计划，后应用

`plan` 不修改 store、desired、lock 或数据库；`apply` 只提交 lock，并重新校验：

- plan 是否过期；
- target 是否一致；
- artifact 是否存在；
- artifact digest 是否与 plan 记录一致。

真正的破坏性迁移、进程重启和流量切换属于受控部署任务，不由 HTTP 请求执行。

### 1.4 不可变制品与完整性

- 制品目录：`extensions/<id>/<version>/<sha256>/`。
- SHA-256 覆盖包内所有文件，排除 `integrity.json`、`signature.json`、`artifact.json`。
- 可选 Ed25519 签名；签名信任根必须来自应用外部配置。
- staging 与最终目录在同一文件系统，commit 使用原子 rename。
- 同一制品重复安装是幂等的。

### 1.5 target 是部署边界

扩展声明 `targets: [admin, portal, standalone]`。同一扩展可以同时支持 Admin 和
Portal，但每个进程只装配自己的 target。Admin 与 Portal 可以有独立版本、独立部署、
独立 lock 和独立运行状态，不应假设两个进程共享同一个 Cordis Context。

### 1.6 失败关闭，可选依赖显式降级

以下情况必须拒绝启动或拒绝安装：

- manifest/schema 不合法；
- 路径逃逸、符号链接、归档炸弹；
- 依赖缺失、版本冲突、依赖环；
- target/database/framework 不兼容；
- digest 或签名不匹配；
- 必需能力没有注册。

可选依赖缺失不提升为必需依赖，必须通过 `optionalMissing` 明确报告。

### 1.7 进程内可信代码，不是安全沙箱

扩展最终以已编译 ESM 在进程内 import。它被假定为可信代码，不是用户生成代码的沙箱。
卸载、禁用和迁移只能解决生命周期问题，不能把恶意进程内代码变成安全隔离。

### 1.8 激活使用重启

v1 固定：

```yaml
lifecycle:
  activation: restart
  preserveData: true
```

不支持任意在线代码热安装、热卸载。安装/升级后由部署系统生成新实例并重启；
`ActivationManager` 只负责单个 target 的状态机和 drain/mount 调用。

### 1.9 扩展机制分层

```text
Manifest       描述我是谁、支持哪些 target、依赖谁、入口在哪里
  ↓
Contribution  启动期声明资源/菜单/页面/状态码/设置/字典/消息/实体/迁移
  ↓
Component     运行期注册 API、Service、事件、任务等 Cordis 组件
  ↓
Module        Pactor 原生前端模块，按 target 装配
  ↓
Migration     方言化 SQL，独立 migration job 执行
```

四层必须分开理解：Contribution 是纯声明，不产生副作用；Component 才执行运行期装配；
Migration 不等于激活；前端 Module 不等于后端 Component。

## 2. 定义

| 术语 | 定义 |
|---|---|
| Extension | 一个独立发布的业务能力包，含 manifest、后端入口、前端 Module、迁移和配置 |
| Manifest | `extension.yaml` 的验证后对象，描述 id、版本、targets、依赖、入口和兼容性 |
| Artifact | 已提交到不可变 store 的扩展目录及 digest |
| Contribution | 启动期声明的资源、导航、页面、状态码、设置、字典、消息、实体和迁移 |
| Component | 运行期挂载的 Cordis 组件，负责注册 API/服务/事件等 |
| Module | Pactor 原生前端模块，按 target 注册，不另造 DSL |
| Desired State | `extensions.yaml`，表达运维希望启用什么 |
| Lock | `extensions.lock.yaml`，记录解析后的版本、digest、source 和依赖 |
| Plan | 比较 desired/lock/store 后的无副作用动作集合 |
| Activation | 按 target 挂载/卸载扩展并记录运行状态 |
| Migration | 扩展提供的方言化 SQL 目录，由统一 migration job 执行 |
| Target | `admin`、`portal` 或 `standalone` |
| Namespace | 扩展 persistence/migration 的唯一逻辑命名空间 |
| Digest | 规范文件哈希清单的 SHA-256 摘要 |
| Optional Dependency | 缺失时显式降级、不阻断必需依赖的扩展 |

## 3. 模块与公共 API

### 3.1 公共子路径

| 子路径 | 能力 |
|---|---|
| `@comlino/extensions` | 全部公共导出 |
| `@comlino/extensions/manifest` | manifest schema、加载、语义校验、路径检查 |
| `@comlino/extensions/source` | ZIP/TGZ 安全打包/解包、Git/npm 获取 |
| `@comlino/extensions/validate` | 目录预检和 `diagnoseExtension()` |
| `@comlino/extensions/store` | 不可变制品库、integrity、Ed25519 签名 |
| `@comlino/extensions/resolve` | 依赖解析、SemVer、环、target/database 兼容 |
| `@comlino/extensions/plan` | 无副作用部署计划和 plan 校验 |
| `@comlino/extensions/activate` | `ActivationManager` 状态机 |
| `@comlino/extensions/lifecycle` | `ExtensionInstaller` 生命周期协调器 |
| `@comlino/extensions/migration` | 扩展迁移收集，交给 Core `MigrationRunner` |
| `@comlino/extensions/contributions` | 加载编译后的 contributions/component 入口 |
| `@comlino/extensions/load` | `loadDeployment()`，按 target 加载已启用扩展 |

### 3.2 源码模块

| 文件 | 作用 | 主要导出 |
|---|---|---|
| `manifest/index.ts` | manifest 解析与验证 | `ExtensionManifest`、`loadManifest()`、`validateManifestObject()`、`validateExtensionDirectory()`、`isSafeRelativePath()` |
| `source/archive.ts` | 安全归档与完整性 | `extractArchive()`、`extractZip()`、`extractTar()`、`packExtension()`、`buildIntegrity()`、`verifyIntegrity()` |
| `source/remote.ts` | Git/npm 获取 | `fetchGitSource()`、`fetchNpmSource()`、`SourceSecurityError` |
| `store/index.ts` | 不可变制品库 | `ArtifactStore`、`InstalledArtifact`、`signIntegrity()`、`verifyArtifactSignature()` |
| `resolve/index.ts` | 依赖解析 | `resolveExtensions()`、`reverseDependencies()`、`ResolutionError` |
| `plan/state.ts` | desired/lock 文件 | `loadDesiredState()`、`saveDesiredState()`、`loadLock()`、`saveLock()`、`buildLock()`、`setDesired()` |
| `plan/index.ts` | 部署计划 | `createPlan()`、`validatePlan()`、`ExtensionPlan`、`PlanAction` |
| `activate/index.ts` | 运行状态机 | `ActivationManager`、`ActivationRecord`、`ActivationState` |
| `lifecycle/index.ts` | 生命周期协调 | `ExtensionInstaller`、`OperationLog`、`InstallResult` |
| `migration/index.ts` | 迁移协调 | `ExtensionMigrationCoordinator` |
| `contributions/index.ts` | 代码入口加载 | `loadContributionSource()`、`loadExtensionComponent()`、`loadEnabledContributions()` |
| `load/index.ts` | 部署加载 | `loadDeployment()`、`LoadedDeployment` |
| `validate/index.ts` | 预检诊断 | `diagnoseExtension()`、`DoctorIssue` |

### 3.3 数据流

```mermaid
flowchart LR
  S[Git / npm / ZIP / TGZ / local] --> X[safe extract / stage]
  X --> V[manifest + files + config validate]
  V --> I[integrity + optional signature]
  I --> A[(immutable artifact store)]
  A --> R[resolve dependency graph]
  D[extensions.yaml] --> R
  R --> P[side-effect-free plan]
  L[extensions.lock.yaml] --> P
  P --> AP[apply lock]
  AP --> LD[loadDeployment]
  LD --> C[ContributionSource + Cordis Component]
  C --> APP[ComlinoApplication]
  A --> M[extension migrations]
  M --> MR[Core MigrationRunner]
```

## 4. 扩展包与 Manifest

### 4.1 推荐目录

```text
customer/
  extension.yaml
  package.json
  dist/
    contributions.js
    component.js
    admin/component.js
    portal/component.js
  modules/
    customer/
  migrations/
    sqlite/
    mysql/
    postgresql/
  config/
    schema.json
    defaults.yaml
  resources/i18n/
  integrity.json
  signature.json
```

规则：

- manifest 支持 `extension.yaml`、`extension.yml`、`extension.json`；推荐统一使用 YAML；
- 所有路径相对包根，必须使用 `./` 形式；
- 不允许 `..`、绝对路径、反斜杠、NUL、符号链接或特殊文件；
- `dist/` 只放预编译 ESM 和必要资源，不放构建缓存、凭据或开发数据库；
- `package.json` 的 version 必须与 manifest 一致；
- 本地开发包和外部发布包使用同一规范，生产必须生成不可变制品。

### 4.2 Manifest 示例

```yaml
schemaVersion: '1.0'
id: example.customer
name: CRM Customer
version: '0.1.0'
publisher: example
license: MIT
category: fullstack
targets: [admin, portal]

compatibility:
  comlino: '^1.0.0'
  cordis: '>=4.0.0-rc.0 <5.0.0'
  pactor: '^1.0.0'
  databases: [sqlite, mysql, postgresql]

dependencies:
  extensions: {}
  optionalExtensions: {}

backend:
  contributions: ./dist/contributions.js
  components:
    shared: ./dist/component.js
    admin: ./dist/admin/component.js
    portal: ./dist/portal/component.js

frontend:
  modules:
    - id: example.customer-ui
      path: ./modules/customer
      targets: [admin, portal]

persistence:
  namespace: crm
  migrations: ./migrations

configuration:
  schema: ./config/schema.json
  defaults: ./config/defaults.yaml

lifecycle:
  activation: restart
  preserveData: true
```

### 4.3 字段语义

| 字段 | 约束 |
|---|---|
| `schemaVersion` | 当前固定 `1.0` |
| `id` | 稳定反向域名，例如 `example.customer`；不能是随机或可复用名称 |
| `version` | 严格 SemVer；一个 target 同时只允许一个版本 |
| `targets` | `admin` / `portal` / `standalone` 的非空子集 |
| `compatibility.comlino` | 框架 SemVer range |
| `compatibility.cordis` | Cordis SemVer range，可选 |
| `compatibility.pactor` | Pactor SemVer range，可选 |
| `compatibility.databases` | 扩展支持的数据库方言 |
| `dependencies.extensions` | 必需依赖，缺失/冲突/环时 fail closed |
| `dependencies.optionalExtensions` | 可选依赖，缺失时通过 `optionalMissing` 显式降级 |
| `backend.contributions` | 编译后纯声明入口 |
| `backend.components` | 运行期 Cordis 组件入口，可按 target 覆盖 |
| `frontend.modules` | Pactor 原生 Module，`package` 或 `path` 二选一 |
| `persistence.namespace` | 唯一迁移命名空间 |
| `persistence.migrations` | 方言子目录根 |
| `configuration` | 配置 JSON Schema 和默认值，默认值必须通过 schema |
| `lifecycle` | v1 固定 restart + preserveData |

只提供 UI 的扩展可以没有 `backend`，但必须有 `frontend`；反过来纯后端扩展可以没有
`frontend`。Manifest schema 要求 `backend` 或 `frontend` 至少一个。

### 4.4 Contribution 入口

`backend.contributions` 必须 export `contribute(registrar)`：

```ts
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources([
    {
      code: 'crm.customer:list',
      labelKey: 'crm.customer.list',
      scope: 'tenant',
      targets: ['portal']
    }
  ])
  registrar.migrations('./migrations')
  registrar.statusCodes([{ code: 'CRM.FAILED', httpStatus: 422, messageKey: 'crm.failed' }])
}
```

`contribute()` 是启动期纯声明收集：不能连接数据库、启动定时器、发网络请求或产生其他副作用。
必须支持 `export function contribute`、`export default { contribute }` 或
`export default function`。

### 4.5 Component 入口

`backend.components` 对应一个 Cordis 组件：

```ts
export default function component(ctx) {
  const api = ctx.get('api')
  api.register({
    id: 'crm.customer.list',
    method: 'GET',
    path: '/api/crm/customers',
    access: { type: 'resource', resource: 'crm.customer:list', scope: 'tenant' },
    handler: () => ({ items: [] })
  })
}
component.inject = ['api']
```

支持函数组件或带 `apply` 的对象组件。组件 id 固定为 `extension:<extensionId>`，
target 由部署目标决定，不读取 manifest 中的任意可执行字符串。

## 5. 生命周期

### 5.1 状态分离

```mermaid
stateDiagram-v2
  [*] --> Acquired
  Acquired --> Verified
  Acquired --> Rejected
  Verified --> Installed
  Installed --> Removed
```

```mermaid
stateDiagram-v2
  [*] --> Disabled
  Disabled --> Pending
  Pending --> Starting
  Starting --> Active
  Starting --> Failed
  Active --> Draining
  Draining --> Disabled
  Draining --> Failed
  Failed --> Pending
```

### 5.2 安装、启用、计划、应用

```mermaid
sequenceDiagram
  participant O as Operator/CI
  participant I as ExtensionInstaller
  participant S as ArtifactStore
  participant D as desired.yaml
  participant L as lock.yaml
  participant P as Plan

  O->>I: installArchive / installDirectory
  I->>I: validate manifest + files + config
  I->>S: stage, integrity, optional signature
  S-->>I: InstalledArtifact
  O->>I: enable(id, version, targets)
  I->>D: atomic desired state
  O->>I: plan()
  I->>P: resolve desired + artifacts + lock
  P-->>O: actions + nextLock + expiry
  O->>I: apply(plan)
  I->>I: revalidate expiry/target/digests
  I->>L: atomic lock
  O->>O: deploy/restart + migrations
```

### 5.3 激活、drain 和 reconcile

`ActivationManager` 是**单个 applicationId + target** 的状态机：

- `activate` 先检查必需依赖是否 ACTIVE；
- `PENDING` → `STARTING` → mount → readiness → `ACTIVE`；
- mount/readiness 失败会调用 `unmount` 并进入 `FAILED`；
- `deactivate` 进入 `DRAINING`，有界超时后 `DISABLED`；
- 调用方通过 `dependents` 传入反向依赖；active dependents 默认阻止 disable，显式 `cascade` 时按逆拓扑停用；
- 传入 `ActivationStore` 时，状态变更会持久化；
- 重启后 `load()` 只加载同 application/target 的记录，`reconcile()` 对齐 desired。

它不是在线热加载器。真正的代码更新需要新制品、重新计划和重启新实例。

### 5.4 升级与回退

升级流程：

1. 安装新版本制品（旧版本保留）；
2. `enable` 指向新版本；
3. `plan` 生成 `UPGRADE`、`MIGRATE`、可选 `REBUILD_CLIENT`；
4. 独立 migration job 执行迁移；
5. 部署新实例并 drain 旧实例；
6. 回退只在 schema 向后兼容时恢复旧制品。

MySQL DDL 可能隐式提交；部分失败必须标 `DIRTY` 并人工修复，不能盲目重试。

### 5.5 卸载与数据保留

卸载只删除制品和 desired/lock 记录，不删除：

- 业务表；
- 配置；
- 审计；
- 业务数据。

高权限 purge 是独立的、需要备份和范围确认的运维操作。当前实现还要求扩展不再对任何
target 启用；如果传入 `ActivationManager`，还会拒绝 PENDING/STARTING/ACTIVE/DRAINING
状态的制品。

### 5.6 迁移

`ExtensionMigrationCoordinator`：

- 收集扩展 `persistence.migrations`；
- 检查 persistence namespace 唯一；
- 按依赖顺序交给 Core `MigrationRunner`；
- 使用 checksum 保证历史 migration 不可变；
- 区分 applied/skipped/failed；
- 不假定迁移事务性，失败时保留可诊断状态。

迁移必须由独立任务用 migration owner 执行；应用启动只验证 schema 兼容，不自动做破坏性升级。

## 6. 使用方式

### 6.1 CLI

```bash
comlino extension validate ./modules/customer
comlino extension pack ./modules/customer --format zip
comlino extension install ./dist/customer.zip
comlino extension list
comlino extension inspect example.customer
comlino extension upgrade example.customer --source ./dist/customer-0.2.0.zip
comlino extension enable example.customer --target portal
comlino extension disable example.customer --target portal
comlino extension plan --out ./deploy/plan.json
comlino extension apply ./deploy/plan.json
comlino extension uninstall example.customer
```

开发期可以：

```bash
comlino extension link ./modules/customer
```

`link` 只适用于本地开发，生产必须安装不可变制品。

### 6.2 校验与打包

```ts
import { validateExtensionDirectory, packExtension } from '@comlino/extensions'

const validation = await validateExtensionDirectory('./modules/customer')
if (!validation.valid) {
  console.error(validation.issues)
}

await packExtension('./modules/customer', './dist/customer.zip', 'zip')
```

### 6.3 安装、计划、应用

```ts
import {
  ArtifactStore,
  ExtensionInstaller,
  OperationLog
} from '@comlino/extensions'

const installer = new ExtensionInstaller({
  store: new ArtifactStore('./extensions', {
    allowUnsigned: true // 开发；生产应配置 trustRoots 并要求签名
  }),
  desiredPath: './config/extensions.yaml',
  lockPath: './config/extensions.lock.yaml',
  framework: {
    comlino: '1.0.0',
    cordis: '4.0.0',
    pactor: '1.0.0',
    database: 'sqlite',
    target: 'portal'
  },
  operations: new OperationLog()
})

await installer.installArchive('./dist/customer.zip')
await installer.enable({
  id: 'example.customer',
  version: '0.1.0',
  targets: { portal: true }
})

const plan = await installer.plan()
await installer.apply(plan)
```

注意：

- `installArchive` / `installDirectory` 只写制品，不激活；
- `enable` 只改 desired，不执行安装；
- `plan` 无副作用；
- `apply` 只提交 lock，不执行迁移或重启；
- `OperationLog` 当前是进程内追加日志，生产审计应使用 Console Audit/操作表。

### 6.4 启动时加载

```ts
import { loadDeployment } from '@comlino/extensions'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({ applicationId: 'my-app', listen: true })
const deployment = await loadDeployment({
  root: process.cwd(),
  target: 'portal',
  database: 'sqlite',
  frameworkVersion: '1.0.0',
  cordisVersion: '4.0.0',
  pactorVersion: '1.0.0',
  allowUnsigned: true // 仅开发
})

const app = new ComlinoApplication({
  applicationId: 'my-app',
  realm: 'portal',
  target: 'portal',
  config,
  sources: [preset.source, ...deployment.sources],
  components: [...preset.components, ...deployment.components],
  core: {
    database: {
      entities: preset.entities,
      // 扩展实体由 snapshot.entities 自动加入 ORM
    }
  }
})
await app.start()
```

返回：

- `artifacts`：按依赖顺序排列的已安装制品；
- `sources`：扩展 contribution source；
- `components`：扩展 Cordis 组件；
- `warnings`：解析警告；
- `optionalMissing`：可选依赖缺失。

`loadDeployment` 只负责加载已启用 target 的贡献和组件，不负责迁移、激活或前端构建。

### 6.5 激活

```ts
import { ActivationManager, InMemoryActivationStore } from '@comlino/extensions'

const activation = new ActivationManager({
  applicationId: 'my-app',
  target: 'portal',
  store: new InMemoryActivationStore(), // 生产可换数据库/健康报告存储
  hooks: {
    async mount({ id, version }) {
      // 新实例装配扩展组件
    },
    async unmount({ id, version }) {
      // 停止任务/订阅/连接
    },
    async readiness({ id }) {
      return true
    }
  },
  drainTimeoutMs: 10_000
})

await activation.load()
await activation.activate({
  id: 'example.customer',
  version: '0.1.0',
  dependencies: []
})
```

### 6.6 迁移

```ts
import { ExtensionMigrationCoordinator } from '@comlino/extensions'

const coordinator = new ExtensionMigrationCoordinator({
  db,
  database: config.database
})

await coordinator.run(deployment.artifacts, {
  order: deployment.artifacts.map((artifact) => artifact.id)
})
```

## 7. 解析与 Plan 语义

### 7.1 依赖解析

- 每个扩展在同一个 target 只能选择一个版本；
- 必需依赖缺失、版本冲突、依赖环、target/database/framework/Pactor 不兼容都会失败；
- 可选依赖缺失时写入 `optionalMissing`，不阻断解析；
- 被依赖但未出现在 desired 中的已安装扩展会被自动纳入，并产生 warning；
- 返回顺序是依赖优先的稳定拓扑序。

### 7.2 Plan 动作

| 动作 | 含义 |
|---|---|
| `INSTALL` | desired 中有、lock 中没有 |
| `UPGRADE` / `DOWNGRADE` | 版本变化 |
| `REPLACE` | 同版本 digest 变化 |
| `REMOVE` | 不再 desired，但仍在当前 target lock 中 |
| `ENABLE` / `DISABLE` | target 变化 |
| `MIGRATE` | 新版本或首次安装声明了迁移 |
| `REBUILD_CLIENT` | frontend modules 变化，需要重新构建客户端 |

`plan.nextLock` 是解析后的锁定图；`apply` 前会重新检查 plan 过期、target 和 digest。
`REBUILD_CLIENT` 是计划动作，不执行浏览器构建；构建由 CI/前端流水线完成。

## 8. 安全模型

| 风险 | 措施 |
|---|---|
| 路径穿越 | 拒绝绝对路径、`..`、反斜杠、NUL；realpath 检查 |
| Zip bomb | 限制 entries、单文件大小、总大小、压缩比 |
| 链接/特殊文件 | 拒绝符号链接、硬链接、设备/FIFO 等 |
| 文件篡改 | SHA-256 canonical integrity；读取时重新校验 |
| 伪造来源 | 可选 Ed25519 签名；信任根来自应用外部配置 |
| Git SSRF/漂移 | host allowlist；解析到不可变 commit |
| npm 脚本 | `npm pack --ignore-scripts`，不执行 lifecycle scripts |
| 生产误装未签名包 | `allowUnsigned=false` 为默认，开发显式开启 |
| 运行期任意代码 | 不把用户生成代码作为进程内扩展；扩展是可信代码 |
| 在线热装 | 不支持；必须重启或新实例部署 |

## 9. 与 ComlinoApplication / Console 集成

推荐装配顺序：

```text
ComlinoApplication
  ├─ core components（config/logging/i18n/security/database）
  ├─ console/admin/portal preset
  ├─ apiComponent()
  ├─ webComponent()
  ├─ deployment.sources（扩展贡献）
  ├─ deployment.components（扩展组件）
  └─ httpComponent()（最后监听）
```

集成规则：

- 扩展贡献必须在组件启动前冻结；
- 扩展组件使用普通 Cordis `inject` / `provides`；
- 扩展资源通过 `ResourceService.sync()` 进入 `cm_resource`，否则 IAM 无法授权；
- 扩展路由必须通过 `ctx.api.register()` 声明，不能直接注册 Fastify 路由；
- 扩展实体通过 `snapshot.entities` 进入同一个 ORM，不能跨领域私有表；
- Admin/Portal 分别调用 `loadDeployment`，只加载各自 target。

## 10. 当前实现边界

以下边界是刻意保留的，不要在文档或调用方中假设不存在：

1. `ExtensionInstaller.apply()` 只提交 lock；不执行迁移、不重建客户端、不重启进程。
2. `loadDeployment()` 从 desired + 已安装 artifacts 解析；lock 由部署控制器在启动前保证与 desired 对应。当前加载器不强制校验 lock。
3. `ActivationManager` 默认使用内存记录；只有传入 `ActivationStore` 才持久化。生产应接入数据库或健康报告。
4. `ActivationManager` 不会自动计算依赖或反向依赖；调用方必须传入 `dependencies` / `dependents`。
5. `REBUILD_CLIENT` 只是 plan 动作；实际前端构建由 CI/构建系统完成。
6. `OperationLog` 是进程内追加日志，不是持久化审计。
7. 签名验证发生在制品 commit 阶段；应用加载阶段重新验证 integrity，不重新建立发布者身份。
8. 扩展是进程内可信代码，不是不可信代码沙箱。
9. 不支持在线热安装、热卸载或跨实例热迁移。
10. 卸载保留业务数据；清理表/租户数据需要独立高权限 purge。
11. 概念上的 ACQUIRED/VERIFIED/INSTALLED/REMOVED 状态由目录和 OperationLog 表达；当前没有独立的 artifact 状态数据库表。

## 11. 测试

```bash
pnpm vitest run packages/extensions/test
pnpm vitest run tests/plugin-integration.test.ts
```

覆盖：

- manifest schema/语义/路径/文件/配置负例；
- ZIP/TGZ 安全解包和完整性；
- 不可变 store、幂等安装、篡改检测、签名策略；
- 依赖顺序、optional 降级、缺失、环、版本冲突；
- plan diff、无副作用、过期/digest 校验；
- activation 状态机、持久化、target 隔离、失败清理、cascade disable；
- desired/lock roundtrip；
- 安装扩展后无需改主工程即可注册 API/资源/导航。

## 12. 常见反模式

| 反模式 | 正确做法 |
|---|---|
| 应用 `main.ts` 直接 import 扩展源码 | 使用 manifest + artifact + loadDeployment |
| 安装即自动激活 | 安装、enable、plan、apply、重启分离 |
| 在 HTTP handler 内执行 git/npm/解包 | 受控 CLI/部署任务执行 |
| 修改已发布 migration | 新增 migration 修正 |
| 卸载时删业务表 | 保留数据；独立 purge |
| 用菜单隐藏代替授权 | 资源 + API + Repository 强授权 |
| 用 `loadDeployment` 代替迁移/构建 | 单独 migration job 和前端构建 |
| 把扩展当安全沙箱 | 不可信代码外置 worker/sandbox |
| 忽略 optionalMissing | 在 plan/日志/运维界面显式展示 |
| 多实例共享内存状态 | 使用持久化 activation/health 状态 |
