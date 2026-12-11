# ComlinoApplication 设计说明

> 概念区别与整合实践见 [`concepts-and-composition.md`](concepts-and-composition.md)。

## 1. 它是什么

`ComlinoApplication` 是 **单个应用进程的装配根（composition root）**，不是框架本体、不是 HTTP Server、不是业务领域，也不是第二个 DI 容器。

它负责把一个应用运行所需的以下内容组合起来：

```text
ConfigService
  + ContributionSource（扩展/Console/业务声明）
  + ComlinoComponentDefinition（Core 组件 + 预设组件 + 扩展组件）
  + Cordis Context
  + Readiness / Drain / Dispose
  = 一个可启动的 Comlino 应用实例
```

一个 `ComlinoApplication` 对应：

- 一个 `applicationId`
- 一个 `realm`（`admin` / `portal` / `standalone`）
- 一个部署 `target`（贡献按 target 过滤）
- 一个 Cordis `Context`
- 一个进程内的组件图
- 至多一个 HTTP 监听器（由 `httpComponent` 提供，不是 Application 自己创建）
- 一个数据库身份（由配置和 `databaseComponent` 决定）

Admin 与 Portal 是 **两个独立进程、两个独立 Application 实例**，共享同一物理数据库，但拥有独立身份域、Auth Key 和 DB 账号。

## 2. 范围边界

### 2.1 属于 ComlinoApplication 的职责

| 职责 | 说明 |
|---|---|
| 贡献收集 | 在启动前调用 `ContributionSource.contribute()`，收集实体、迁移、资源、资源目录、状态码、消息、设置、字典、导航、页面、Module |
| 资源目录加载 | 应用启动入口通过 `loadPackageResourceCatalogs()` 读取依赖包 `resource-catalog.yaml`，与扩展部署加载的目录一起传入 preset |
| 贡献冻结 | 校验重复/冲突后冻结为 `ContributionSnapshot`，运行期不再接受新增 |
| Cordis Context | 创建并持有唯一 `Context`，提供 `config`、`contributions`、`comlino`、`readiness` |
| 组件解析 | 合并 Core 组件、预设组件、扩展组件；按 target 过滤 |
| 依赖排序 | 根据 `inject`/`provides` 做拓扑排序，检测未知依赖、重复 service、依赖环 |
| 生命周期 | `start` / `ready` / `draining` / `stopped` / `failed` |
| 异步启动 | 等待组件 `apply()` 完成，而不仅是 Cordis fiber 状态 |
| 失败回滚 | 启动失败时按逆序释放已经启动的组件 |
| 停止 | 先 readiness=false，执行 drain hook，再按逆依赖顺序 dispose |
| 诊断 | `diagnostics()` 返回 phase、组件状态、贡献数量、readiness |
| 事件 | `comlino/starting`、`comlino/ready`、`comlino/draining`、`comlino/stopped` |

### 2.2 不属于 ComlinoApplication 的职责

| 不负责 | 归属 |
|---|---|
| HTTP 路由、鉴权、校验、Result 包装 | `@comlino/service` 的 `apiComponent` / `httpComponent` |
| 业务领域规则、租户/IAM/审计/文件 | `@comlino/console` |
| Admin/Portal 运营流程 | `@comlino/admin` / `@comlino/portal` 预设 |
| 数据库迁移执行 | 独立 migration job / `comlino db migrate` |
| 扩展安装、校验、plan、apply | `@comlino/extensions` / `@comlino/cli` |
| 进程守护、集群编排、重启策略 | systemd / container / 部署平台 |
| 在线代码热加载 | 设计不支持；激活为 restart 模式 |
| 每租户一个插件实例 | 不创建；租户可用性是 feature policy |
| 任意恶意插件隔离 | 进程内扩展属于可信代码；用户生成代码必须外置 sandbox |

## 3. 它能做什么

### 3.1 生命周期

```text
created
  │ start()
  ▼
collecting ── 收集并校验 ContributionSource
  │
  ▼
starting ─── 创建 Context，注册/排序/启动组件
  │
  ▼
ready ────── 所有组件 ACTIVE，readiness=true
  │ stop()
  ▼
draining ─── readiness=false，执行 drain hooks
  │
  ▼
stopped ──── 组件逆序 dispose，资源释放
```

失败路径：

```text
collecting/starting -> failed
  ├─ 保留原始错误
  ├─ 逆序释放已启动组件
  └─ 不进入 ready，不监听 HTTP
```

### 3.2 公开 API

| API | 用途 |
|---|---|
| `start()` | 收集贡献、创建 Context、启动组件、进入 ready |
| `stop()` | drain、执行 drain hook、逆序释放组件 |
| `diagnostics()` | 返回应用/组件/贡献/readiness 诊断 |
| `onDrain(hook)` | 注册停止前回调，返回取消函数 |
| `addReadinessCheck(check)` | 增加 readiness 检查 |
| `ctx` | 已启动的 Cordis Context |
| `snapshot` | 冻结后的贡献快照 |
| `phase` | 当前生命周期阶段 |
| `startedAt` | ready 时间 |
| `applicationId` / `realm` / `target` | 应用标识与部署目标 |

### 3.3 启动顺序

1. 按顺序执行所有 `ContributionSource.contribute()`；
2. 校验并冻结贡献，生成 `ContributionSnapshot`；
3. 创建唯一 Cordis `Context`；
4. 提供 `config`、`contributions`、`comlino`；
5. 启动 `ReadinessService`；
6. 合并 Core 组件与自定义组件；
7. 按 target 过滤，按 `provides` 检查重复，按 `inject` 检查未知依赖；
8. 按依赖拓扑排序；
9. 逐个 `ctx.use(component)`；
10. 等待 Cordis fiber 和组件异步 `apply()` 都完成；
11. 校验每个组件声明的 `provides` 确实注册了 service；
12. 注册 `components.active` readiness 检查；
13. 进入 `ready`，发出 `comlino/ready`。

### 3.4 停止顺序

1. 设置 phase=`draining`，发出 `comlino/draining`；
2. readiness 立即变为 false；
3. 逆序执行 `onDrain()` hooks；
4. 逆序 dispose 组件 fiber；
5. 逆序执行应用级 disposer；
6. flush 日志；
7. 设置 phase=`stopped`，发出 `comlino/stopped`。

超时由 `shutdownTimeoutMs` 控制；单个组件释放失败不会阻止其他资源释放。

## 4. 如何定义

### 4.1 ApplicationOptions

```ts
const app = new ComlinoApplication({
  applicationId: 'example-saas',
  realm: 'portal',
  target: 'portal',
  config: new ConfigService(config, root),
  sources: [preset.source, ...deployment.sources],
  components: [...preset.components, ...deployment.components],
  core: {
    database: { entities: preset.entities },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  },
  shutdownTimeoutMs: 10_000
})
```

| 字段 | 说明 |
|---|---|
| `applicationId` | 应用标识；参与审计/日志/数据隔离 |
| `realm` | 身份域；Admin/Portal 独立 |
| `target` | 贡献与组件过滤目标 |
| `config` | 已加载并校验的 `ConfigService` |
| `sources` | 启动前贡献来源；来自预设、Console、已安装扩展 |
| `registry` | 可选预构建 ContributionRegistry；通常由 Application 创建 |
| `components` | 自定义/预设/扩展 Cordis 组件 |
| `core` | Core 技术组件选项（database/security/storage/scheduler 等） |
| `coreServices` | `false` 时不安装标准 Core 组件（minimal/test） |
| `shutdownTimeoutMs` | 单组件释放超时，默认 10s |

### 4.2 组件定义

组件不是任意插件对象，必须实现 `ComlinoComponentDefinition`：

```ts
{
  id: 'crm.customer',
  version: '1.0.0',
  targets: ['portal'],
  provides: ['customers'],
  inject: ['database', 'logging', 'api'],
  priority: 10,
  apply(ctx) {
    const customers = new CustomerService(ctx.get('database'))
    const dispose = ctx.provide('customers', customers)
    return () => dispose()
  }
}
```

规则：

- `id` 必须唯一；
- `provides` 声明的 service 必须真实通过 `ctx.provide()` 或 Service 构造函数注册；
- `inject` 必须由其他组件或 Application 提供；
- `targets` 不包含当前 target 时组件不启动；
- `priority` 小者先注册；HTTP 监听组件应使用高 priority 或由 preset 放到最后；
- `apply()` 可以同步或异步，可以返回 cleanup 函数；
- 业务组件不要直接注册 Fastify 路由，使用 `ctx.api.register()`；
- 组件自有定时器/订阅必须通过 `ctx.effect()` 绑定到 fiber，确保释放。

### 4.3 贡献定义

扩展/Console 通过 `ContributionSource` 在启动前声明：

```ts
const source: ContributionSource = {
  extensionId: 'example.customer',
  componentId: 'server',
  version: '0.1.0',
  targets: ['portal'],
  baseDirectory: artifactPath,
  contribute(registrar) {
    registrar.entities([CustomerEntity])
    registrar.migrations('./migrations')
    registrar.resources([
      { code: 'crm.customer:list', labelKey: 'crm.customer.list', scope: 'tenant', targets: ['portal'] }
    ])
    registrar.navigation([
      { code: 'crm.customer', labelKey: 'crm.nav.customer', resource: 'crm.customer:list' }
    ])
  }
}
```

`contribute()` 是纯声明收集：

- 不连接数据库；
- 不启动定时器；
- 不发外部请求；
- 不注册 Fastify 路由；
- 不修改全局状态。

实体和迁移在启动前冻结；业务 service/路由在组件 `apply()` 阶段注册。

## 5. 如何整合

### 5.1 与 preset 整合

Admin/Portal preset 已经组装了 Console、Admin/Portal 领域、API、Web、HTTP：

```ts
import { bootstrapApplication } from '@comlino/core'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({ applicationId: 'example-saas', listen: true })
const app = await bootstrapApplication({
  root: process.cwd(),
  target: 'portal',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { entities: preset.entities },
    security: { /* ... */ }
  }
})
```

`bootstrapApplication()` 只是加载配置、创建 `ComlinoApplication`、调用 `start()` 的便捷入口。

### 5.2 与扩展整合

```ts
import { loadDeployment } from '@comlino/extensions'

const deployment = await loadDeployment({
  root: process.cwd(),
  target: 'portal',
  database: 'sqlite',
  allowUnsigned: true // 仅开发
})

const app = new ComlinoApplication({
  applicationId: 'example-saas',
  realm: 'portal',
  target: 'portal',
  config,
  sources: [preset.source, ...deployment.sources],
  components: [...preset.components, ...deployment.components],
  core: {
    database: { entities: preset.entities },
    security: { /* ... */ }
  }
})
```

- 扩展贡献在 `collecting` 阶段进入快照；
- 扩展组件在 `starting` 阶段挂载；
- 扩展实体由 `databaseComponent` 从 snapshot 自动加入 ORM；
- 扩展页面/资源/导航在启动后由 Console/Web 服务读取；
- 应用主工程不需要 import 扩展源码或手工添加路由。

### 5.3 与 HTTP 整合

```ts
components: [
  ...domainComponents,          // 注册 ctx.api 路由
  apiComponent(),               // 提供 ctx.api
  webComponent(),               // 注册 runtime routes
  httpComponent({
    listen: true,
    after: ['web', 'identity', 'iam', 'tenants', 'audit', 'files'],
    priority: 1000
  })
]
```

`httpComponent` 在 `prepare()` 时 freeze API Registry，所以所有路由组件必须先完成注册。预设通过 `after` 和 priority 保证顺序。

### 5.4 与数据库迁移整合

`ComlinoApplication` 不执行生产 DDL。推荐顺序：

```text
config 校验
  -> comlino db migrate（独立 migration owner）
  -> 启动 Admin/Portal Application
  -> readiness 通过后切流
```

开发环境可以使用 `databaseComponent.createSchema` 或 `db migrate`，生产禁止启动时自动改表。

### 5.5 与多进程/多端整合

```text
Admin process  -> ComlinoApplication(realm=admin, target=admin, authKey=ADMIN_AUTH_KEY)
Portal process -> ComlinoApplication(realm=portal, target=portal, authKey=PORTAL_AUTH_KEY)
                          \                         /
                           shared physical database
```

- 两端独立 Cordis Context、独立组件图、独立 HTTP 监听；
- 不共享内存 pool；
- 共享数据库但账号权限分离；
- 扩展按 target 分别安装/启用；
- 一个进程只创建一个 Application 实例。

## 6. 设计不变量

1. 一个进程一个 Application；不创建第二个 Cordis Context。
2. 贡献在组件启动前冻结；运行期不新增实体/路由/资源。
3. `inject` 是强依赖；可选依赖使用 `ctx.get()` 并显式降级。
4. 重复组件 id、重复 service、未知 inject、依赖环都会导致启动失败。
5. 组件 `apply()` 失败时，已启动组件必须逆序释放。
6. readiness 不等于“端口已监听”；critical 检查失败保持 unready。
7. 业务代码不得直接使用 Fastify、全局 ORM EM 或跨领域私有表。
8. 扩展是可信进程内代码；用户生成代码必须外置沙箱。
9. 生产迁移与启动分离；启动不自动执行破坏性 schema 变更。
10. Admin/Portal 不共享 Application、Token、Auth Key 或数据库账号。

## 7. 它不是什么

- 不是 Web 框架：HTTP 由 Service 层适配 Fastify。
- 不是业务框架：领域在 Console/Admin/Portal。
- 不是插件市场：安装/解析/计划在 Extensions/CLI。
- 不是进程管理器：重启、守护、扩缩容由部署平台负责。
- 不是安全沙箱：进程内扩展默认可信。
- 不是热更新容器：新增代码/路由/实体默认重启。
