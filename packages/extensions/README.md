# @comlino/extensions

这个包解决一个很具体的问题：

> 业务功能想在独立仓库里开发，打包后安装到 Comlino 应用里，
> 不修改应用主工程，就能增加 API、菜单、页面、数据库迁移和前端模块。

比如客户要一个 CRM 扩展：

1. 在 `customer/` 独立仓库开发；
2. 打成 `customer.zip`；
3. 安装到应用的扩展仓库；
4. 在配置里启用；
5. 生成一份“部署变更单”；
6. 确认后更新锁文件；
7. 运行迁移，重启应用；
8. 应用启动时加载 CRM 的接口、菜单和页面。

这套流程的核心不是“动态热插拔”，而是：**可安装、可审查、可重复部署的扩展包**。

---

## 1. 先解释最重要的词：Plan 是什么？

很多人看到 `plan` 会以为是“定时计划”或“任务调度”，这里不是。

在本包里：

> **Plan = 部署变更单。**
>
> 它只是列出“如果现在部署，会发生哪些变化”，不会改任何东西。

可以把它理解成装修前的报价单：

- `plan`：师傅上门测量，列一份报价单：拆哪面墙、换哪些灯、多少钱；
- `apply`：你签字确认，师傅才真正开工；
- `install`：把材料先搬进仓库；
- `activate`：房子真正开始使用；
- `migrate`：真正动水电和墙体。

所以 `plan` 不是“计划任务”，也不是“自动执行器”。它是一个**只读的变更预览**。

### Plan 里有什么？

一份 plan 大概长这样：

```json
{
  "planId": "plan-8a3d...",
  "target": "portal",
  "expiresAt": "2026-12-04T10:15:00.000Z",
  "actions": [
    {
      "type": "INSTALL",
      "id": "example.customer",
      "toVersion": "0.1.0",
      "digest": "sha256:..."
    },
    {
      "type": "REBUILD_CLIENT",
      "id": "client",
      "reason": "frontend modules changed"
    }
  ]
}
```

`actions` 就是这次部署要做的事情：

| 动作 | 通俗含义 |
|---|---|
| `INSTALL` | 新装一个扩展 |
| `UPGRADE` | 升到新版本 |
| `DOWNGRADE` | 降回旧版本 |
| `REPLACE` | 版本没变，但安装内容变了 |
| `REMOVE` | 从当前 target 移除 |
| `ENABLE` | 在某个 target 启用 |
| `DISABLE` | 在某个 target 停用 |
| `MIGRATE` | 需要执行数据库迁移 |
| `REBUILD_CLIENT` | 前端模块变了，需要重新构建前端 |

### 为什么不能直接安装完就生效？

因为生产部署最怕两件事：

1. 不知道这次到底改了什么；
2. 操作到一半发现文件、版本或数据库不对。

所以这里把动作拆开：

```text
安装制品  →  写期望状态  →  生成 plan  →  人工/CI 审查  →  apply 锁文件  →  迁移  →  重启
```

`plan` 负责回答“会发生什么”；`apply` 负责“确认这份变更单仍然有效”。

`apply` 还会再检查：

- plan 有没有过期；
- target 是否正确；
- 制品是否还在；
- 制品内容（digest）有没有变化。

任何一项不一致，就拒绝应用，避免拿旧变更单部署新东西。

---

## 2. 术语表：先用人话理解

| 术语 | 你可以把它理解成 | 说明 |
|---|---|---|
| **Extension** | 一个可安装的业务功能包 | 例如 CRM、知识库、报表 |
| **Manifest** | 安装包的说明书 | `extension.yaml`，写清楚 id、版本、支持哪些 target、依赖谁 |
| **Artifact** | 解压后固定下来的安装内容 | 放在 `extensions/<id>/<version>/<digest>/`，内容不可变 |
| **Digest** | 文件指纹 | 所有文件算出的 SHA-256，用来判断内容有没有被改 |
| **Desired State** | 你想装什么 | `config/extensions.yaml`，表达“我希望启用哪个版本” |
| **Lock** | 已批准的安装清单 | `config/extensions.lock.yaml`，记录最终批准的版本、指纹和来源 |
| **Plan** | 部署变更单 | 只读预览，列出要安装/升级/删除/迁移什么 |
| **Apply** | 确认变更单 | 再次校验 plan，通过后写入 lock；不负责迁移和重启 |
| **Activation** | 真正启动扩展 | 在进程内挂载组件、检查 readiness、切换运行状态 |
| **Contribution** | 启动前提交的声明清单 | 声明资源、菜单、页面、状态码、设置、迁移等，只登记，不执行 |
| **Component** | 真正运行的代码 | Cordis 组件，负责注册 API、启动任务、连接服务等 |
| **Module** | 前端页面包 | Pactor 原生模块，按 target 装配 |
| **Migration** | 数据库升级脚本 | 放在 `migrations/{sqlite,mysql,postgresql}/`，由独立任务执行 |
| **Target** | 扩展运行在哪个端 | `admin`、`portal` 或 `standalone` |
| **Namespace** | 迁移/表的命名空间 | 避免多个扩展互相改表 |
| **Optional Dependency** | 可选依赖 | 没有它也能工作，但功能会降级，必须显式报告 |

---

## 3. 四层结构：先声明，再运行

理解扩展，先分清这四层：

```text
Manifest        说明书：我是谁，依赖谁，入口在哪
  ↓
Contribution    清单：我要声明哪些资源、菜单、页面、状态码、迁移
  ↓
Component       代码：启动时注册 API、服务、任务
  ↓
Module          前端：Pactor 页面模块
```

再加上一条独立的数据库线：

```text
Migration       数据库升级脚本，由独立 migration job 执行
```

它们的关系可以这样理解：

- **Contribution 是“开店前提交的清单”**：菜单、许可证、消防图，只提交，不营业。
- **Component 是“开门后真正干活的店员”**：注册接口、启动任务、处理请求。
- **Migration 是“装修施工”**：改数据库结构，必须单独执行，不等同于扩展启动。
- **Module 是“前端页面”**：后端 Component 和前端 Module 是两套东西，不要混在一起。

---

## 4. 一次完整的扩展流程

下面用 CRM 扩展走一遍。

### 第 1 步：开发并打包

```text
customer/
  extension.yaml
  package.json
  dist/contributions.js
  dist/component.js
  migrations/
  config/
```

打包：

```bash
comlino extension validate ./modules/customer
comlino extension pack ./modules/customer --format zip
```

产物是 `customer.zip`，里面有 manifest、编译后的 JS、迁移和配置。

### 第 2 步：安装制品

```bash
comlino extension install ./dist/customer.zip
```

安装只做两件事：

1. 校验包内容；
2. 把内容放进不可变制品仓库。

它**不会启用扩展，也不会重启应用**。

### 第 3 步：写期望状态

```bash
comlino extension enable example.customer --target portal
```

这一步只是修改：

```text
config/extensions.yaml
```

表示“我希望 Portal 启用 `example.customer@0.1.0`”。

### 第 4 步：生成部署变更单

```bash
comlino extension plan --out ./deploy/plan.json
```

这一步只读，输出：

- 要安装什么；
- 要升级/降级什么；
- 要删除什么；
- 要不要迁移；
- 要不要重建前端。

此时**还没有改 lock、数据库或运行中的服务**。

### 第 5 步：审查后应用

```bash
comlino extension apply ./deploy/plan.json
```

`apply` 会重新检查 plan 是否过期、target 是否匹配、制品 digest 是否一致。
通过后只写入：

```text
config/extensions.lock.yaml
```

它**不执行迁移、不重启进程、不热加载代码**。

### 第 6 步：迁移和重启

```bash
# 独立 migration job
comlino db migrate

# 由部署系统发布新版本并重启
```

应用启动时：

1. 读取 `extensions.yaml` 和已安装制品；
2. 解析依赖；
3. 加载 contribution 和 component；
4. 挂载到 `ComlinoApplication`；
5. 进入运行状态。

---

## 5. 扩展包和 Manifest

### 5.1 推荐目录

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

- manifest 支持 `extension.yaml`、`extension.yml`、`extension.json`，推荐统一用 YAML；
- 所有路径必须写成 `./` 开头的相对路径；
- 不允许 `..`、绝对路径、反斜杠、NUL、符号链接或特殊设备文件；
- `dist/` 只放预编译 ESM 和必要资源，不放构建缓存、凭据或开发数据库；
- `package.json` 的 `version` 必须和 manifest 一致；
- 生产环境安装的是不可变制品，不是源码目录。

### 5.2 Manifest 示例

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

### 5.3 字段怎么读

| 字段 | 说明 |
|---|---|
| `id` | 扩展的稳定标识，例如 `example.customer`，不要随便改 |
| `version` | 严格 SemVer；同一个 target 同时只允许一个版本 |
| `targets` | 这个扩展能装到 `admin`、`portal`、`standalone` 中的哪些端 |
| `compatibility` | 要求的 Comlino / Cordis / Pactor 版本，以及支持的数据库 |
| `dependencies.extensions` | 必需依赖，缺失或冲突就拒绝启动 |
| `dependencies.optionalExtensions` | 可选依赖，缺失时降级并写入 `optionalMissing` |
| `backend.contributions` | 启动前声明资源/菜单/页面等的入口 |
| `backend.components` | 运行期 Cordis 组件入口，可以按 target 分开 |
| `frontend.modules` | Pactor 前端模块，`package` 和 `path` 二选一 |
| `persistence.namespace` | 迁移命名空间，必须唯一 |
| `persistence.migrations` | 迁移目录，下面按数据库方言分目录 |
| `configuration` | 扩展配置的 JSON Schema 和默认值 |
| `lifecycle` | v1 固定重启激活，卸载保留数据 |

只做 UI 的扩展可以没有 `backend`，但必须有 `frontend`；纯后端扩展可以没有
`frontend`。Manifest 要求至少有一个。

---

## 6. Contribution 和 Component 到底有什么区别？

这是最容易混淆的地方。

### Contribution：启动前登记清单

`backend.contributions` 指向一个编译后的 JS 文件，它必须导出：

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
  registrar.statusCodes([
    { code: 'CRM.FAILED', httpStatus: 422, messageKey: 'crm.failed' }
  ])
}
```

这个函数只做声明：

- 不连接数据库；
- 不启动定时器；
- 不发网络请求；
- 不注册 Fastify 路由。

它声明的资源、菜单、页面、状态码、设置、字典、消息、实体、迁移，会在应用启动前被收集并冻结。

### Component：运行期真正执行

`backend.components` 指向 Cordis 组件：

```ts
export default function component(ctx) {
  const api = ctx.get('api')
  api.register({
    id: 'crm.customer.list',
    method: 'GET',
    path: '/api/crm/customers',
    access: {
      type: 'resource',
      resource: 'crm.customer:list',
      scope: 'tenant'
    },
    handler: () => ({ items: [] })
  })
}
component.inject = ['api']
```

Component 才能注册 API、获取服务、启动任务、订阅事件。

一句话：

> **Contribution 负责“报备”，Component 负责“干活”。**

---

## 7. 状态和生命周期

### 7.1 不要把四件事混成一个状态

| 状态 | 你可以理解成 | 存放位置 |
|---|---|---|
| 已安装 | 材料已经放进仓库 | `extensions/<id>/<version>/<digest>/` |
| 期望状态 | 我想启用什么 | `config/extensions.yaml` |
| 锁定状态 | 已经批准的安装清单 | `config/extensions.lock.yaml` |
| 运行状态 | 现在进程里是否真的在用 | `ActivationManager` / 健康报告 |

例如：

- “已安装”不等于“已启用”；
- “已启用”不等于“已经部署”；
- “apply 了”不等于“已经重启”；
- “重启了”不等于“扩展一定健康”。

### 7.2 安装状态

```mermaid
stateDiagram-v2
  [*] --> Acquired
  Acquired --> Verified
  Acquired --> Rejected
  Verified --> Installed
  Installed --> Removed
```

注意：当前实现里，这些概念主要由制品目录和操作日志体现，没有单独的 artifact 状态表。

### 7.3 运行状态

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

`ActivationManager` 是单个 `applicationId + target` 的状态机：

- `activate` 检查依赖是否已经 ACTIVE；
- 先进入 `PENDING`，再进入 `STARTING`；
- 调用 `mount` 挂载组件；
- 调用 `readiness` 检查是否就绪；
- 成功进入 `ACTIVE`，失败进入 `FAILED` 并调用 `unmount` 清理；
- `deactivate` 先进入 `DRAINING`，有界等待后进入 `DISABLED`。

它不是“在线热更新器”。新代码需要新制品、重新 plan/apply、重启新实例。

---

## 8. 最短使用路径

### 8.1 CLI

```bash
# 检查扩展目录
comlino extension validate ./modules/customer

# 打包
comlino extension pack ./modules/customer --format zip

# 安装（只放制品，不启用）
comlino extension install ./dist/customer.zip

# 希望 Portal 启用
comlino extension enable example.customer --target portal

# 生成变更单（只读）
comlino extension plan --out ./deploy/plan.json

# 审查 plan.json 后应用
comlino extension apply ./deploy/plan.json

# 独立执行数据库迁移
comlino db migrate

# 由部署系统重启应用
```

其他命令：

```bash
comlino extension list
comlino extension inspect example.customer
comlino extension disable example.customer --target portal
comlino extension upgrade example.customer --source ./dist/customer-0.2.0.zip
comlino extension uninstall example.customer
```

开发期可以：

```bash
comlino extension link ./modules/customer
```

`link` 只用于本地开发，生产必须安装不可变制品。

### 8.2 代码方式：安装和计划

```ts
import {
  ArtifactStore,
  ExtensionInstaller,
  OperationLog
} from '@comlino/extensions'

const installer = new ExtensionInstaller({
  store: new ArtifactStore('./extensions', {
    allowUnsigned: true // 开发；生产应配置 trustRoots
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

- `installArchive` / `installDirectory`：只写制品；
- `enable`：只改期望状态；
- `plan`：只读预览；
- `apply`：只写 lock；
- `OperationLog`：当前是进程内日志，不是持久审计。

### 8.3 应用启动时加载

```ts
import { loadDeployment } from '@comlino/extensions'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({
  applicationId: 'my-app',
  listen: true
})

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
      entities: preset.entities
    }
  }
})

await app.start()
```

`loadDeployment` 返回：

- `artifacts`：按依赖顺序排列的已安装扩展；
- `sources`：启动前声明的 contribution；
- `components`：运行期组件；
- `warnings`：解析警告；
- `optionalMissing`：缺失的可选依赖。

它只负责加载贡献和组件，不负责迁移、激活或前端构建。

### 8.4 显式管理激活状态

```ts
import {
  ActivationManager,
  InMemoryActivationStore
} from '@comlino/extensions'

const activation = new ActivationManager({
  applicationId: 'my-app',
  target: 'portal',
  store: new InMemoryActivationStore(),
  hooks: {
    async mount({ id, version }) {
      // 挂载扩展组件
    },
    async unmount({ id, version }) {
      // 停止任务、连接、订阅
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

`ActivationStore` 不传时只在内存中记录；生产环境应接入数据库或健康报告存储。

---

## 9. 依赖解析和 Plan 的细节

### 9.1 依赖解析

解析器会做这些事：

- 同一个 target 只能选一个版本；
- 必需依赖必须存在且版本满足范围；
- 检测循环依赖；
- 可选依赖缺失时记录到 `optionalMissing`；
- 检查 Comlino / Cordis / Pactor / 数据库 / target 是否兼容；
- 返回依赖优先的稳定顺序。

如果解析失败，`plan` 直接失败，不会产生半成品计划。

`extensions.lock.yaml` 的 `dependencies` 保存的是**解析后的精确版本**，不是
manifest 中的 SemVer 范围；否则 lock 不能表达实际选中的依赖图。

### 9.2 Plan 动作

| 动作 | 含义 |
|---|---|
| `INSTALL` | 期望状态里有，但 lock 里没有 |
| `UPGRADE` / `DOWNGRADE` | 版本发生变化 |
| `REPLACE` | 版本相同，但 digest 变了 |
| `REMOVE` | 当前 target 不再需要 |
| `ENABLE` / `DISABLE` | 某个 target 的启用状态变化 |
| `MIGRATE` | 新版本或首次安装声明了迁移 |
| `REBUILD_CLIENT` | 前端模块变化，需要重新构建 |

### 9.3 Plan 的安全检查

`apply` 之前会重新检查：

- plan 是否过期；
- plan 的 target 是否与当前应用一致；
- 制品是否存在；
- 制品 digest 是否和 plan 中记录的一致。

这是为了防止：

- 拿三天前的变更单部署今天的版本；
- 把 Portal 的 plan 用到 Admin；
- 制品被替换后仍然应用；
- 计划时和部署时的环境不一致。

---

## 10. 安全设计

| 风险 | 处理 |
|---|---|
| 压缩包路径穿越 | 拒绝绝对路径、`..`、反斜杠和 NUL |
| Zip bomb | 限制条目数、单文件大小、总大小和压缩比 |
| 符号链接/特殊文件 | 解包时拒绝 |
| 文件被篡改 | SHA-256 完整性校验 |
| 发布者伪造 | 可选 Ed25519 签名，信任根来自应用外部配置 |
| Git 地址 SSRF | 只允许配置的 host，并固定到不可变 commit |
| npm 安装脚本 | `npm pack --ignore-scripts`，不执行 lifecycle scripts |
| 生产误装未签名包 | 默认 `allowUnsigned=false`，开发显式开启 |
| 在线热装恶意代码 | 不支持热装；扩展是进程内可信代码 |

需要特别说明：

> 扩展不是安全沙箱。它和主应用在同一个进程里运行。
> 用户生成的代码不能直接当扩展执行，必须放到外置 worker/sandbox。

---

## 11. 和 ComlinoApplication / Console 的关系

推荐装配顺序：

```text
ComlinoApplication
  ├─ core components（config/logging/i18n/security/database）
  ├─ console/admin/portal preset
  ├─ apiComponent()
  ├─ webComponent()
  ├─ deployment.sources（扩展 contribution）
  ├─ deployment.components（扩展 component）
  └─ httpComponent()（最后监听）
```

集成时注意：

- Contribution 必须在组件启动前冻结；
- Component 使用普通 Cordis `inject` / `provides`；
- 扩展资源要经过 `ResourceService.sync()` 同步到 `cm_resource`，否则 IAM 无法授权；
- 扩展路由必须通过 `ctx.api.register()` 注册；
- 扩展实体通过 `snapshot.entities` 进入同一个 ORM；
- Admin 和 Portal 分别调用 `loadDeployment`，只加载自己的 target。

---

## 12. 当前实现的边界

这些不是“未来再说”的空话，而是现在就应该知道的限制：

1. `apply()` 只写 lock，不执行迁移、不重建客户端、不重启进程。
2. `loadDeployment()` 默认根据 `extensions.yaml` 和已安装制品解析，不强制校验 lock；传入 `verifyLock: true` 时会校验版本、digest 和 target，启动时应由部署控制器保证一致性。
3. `ActivationManager` 不传 `ActivationStore` 时只记录在内存里。
4. `ActivationManager` 不会自动计算依赖和反向依赖，`dependencies` / `dependents` 要由调用方传入。
5. `REBUILD_CLIENT` 只是 plan 动作，真正构建由 CI 完成。
6. `OperationLog` 是进程内日志，不是持久化审计。
7. 签名在安装提交阶段验证；启动加载时重新校验文件完整性，不重新验证发布者身份。
8. 扩展是进程内可信代码，不是不可信代码沙箱。
9. 不支持在线热安装、热卸载或跨实例热迁移。
10. 卸载只删制品，不删业务表、配置、审计或业务数据；清理数据需要独立的高权限 purge。

---

## 13. 常见误解

### “plan 是定时任务吗？”

不是。它是部署变更单，只读预览。

### “install 完就生效了吗？”

不是。安装只是把制品放进仓库，还要 enable、plan、apply、迁移和重启。

### “apply 会重启应用吗？”

不会。`apply` 只写 lock；重启由部署系统负责。

### “loadDeployment 会执行迁移吗？”

不会。迁移由 `ExtensionMigrationCoordinator` 和独立 migration job 执行。

### “扩展能热更新吗？”

不能。v1 是重启激活，不支持在线替换代码。

### “扩展是沙箱吗？”

不是。扩展是进程内可信代码。不可信代码必须外置执行。

### “卸载会删数据库表吗？”

不会。卸载保留业务数据，清理数据是独立的 purge 操作。

### “plan 能不能跳过？”

开发和测试可以简化流程，但生产部署不建议跳过。plan 是让变更可审查、可复现的关键步骤。

---

## 14. API 速查

### 14.1 公共子路径

| 子路径 | 作用 |
|---|---|
| `@comlino/extensions` | 全部公共导出 |
| `@comlino/extensions/manifest` | manifest 加载、校验、路径检查 |
| `@comlino/extensions/source` | ZIP/TGZ 安全打包/解包、Git/npm 获取 |
| `@comlino/extensions/validate` | 目录预检 |
| `@comlino/extensions/store` | 不可变制品库、完整性、签名 |
| `@comlino/extensions/resolve` | 依赖解析 |
| `@comlino/extensions/plan` | 生成/校验部署变更单 |
| `@comlino/extensions/activate` | 激活状态机 |
| `@comlino/extensions/lifecycle` | 安装器生命周期协调 |
| `@comlino/extensions/migration` | 扩展迁移协调 |
| `@comlino/extensions/contributions` | 加载 contribution/component |
| `@comlino/extensions/load` | 启动时加载已启用扩展 |

### 14.2 常用函数

| 函数 | 用途 |
|---|---|
| `validateExtensionDirectory()` | 检查扩展目录是否合法 |
| `packExtension()` | 打成 ZIP/TGZ |
| `extractArchive()` | 安全解包 |
| `ArtifactStore` | 管理不可变制品 |
| `ExtensionInstaller` | 安装、启用、plan、apply、卸载 |
| `resolveExtensions()` | 解析依赖 |
| `createPlan()` | 生成变更单 |
| `ActivationManager` | 管理运行状态 |
| `ExtensionMigrationCoordinator` | 执行扩展迁移 |
| `loadDeployment()` | 应用启动时加载扩展 |

---

## 15. 测试

```bash
pnpm vitest run packages/extensions/test
pnpm vitest run tests/plugin-integration.test.ts
```

覆盖：

- manifest 校验与路径安全；
- ZIP/TGZ 解包和完整性；
- 不可变制品、幂等安装、篡改检测、签名策略；
- 依赖顺序、可选依赖、缺失、环、版本冲突；
- plan 动作、无副作用、过期和 digest 校验；
- 激活状态机、持久化、target 隔离、失败清理；
- desired/lock 读写；
- 安装扩展后无需修改主工程即可注册 API、资源和导航。

---

## 16. 不要这样做

| 不要 | 应该 |
|---|---|
| 在应用 `main.ts` 直接 import 扩展源码 | 走 manifest + artifact + loadDeployment |
| 安装后假设扩展已经生效 | 还要 enable、plan、apply、迁移、重启 |
| 在 HTTP 请求里执行 git/npm/解包 | 用受控 CLI 或部署任务 |
| 修改已经发布的 migration | 新增 migration 修正 |
| 卸载时删业务表 | 保留数据，独立 purge |
| 用菜单隐藏代替授权 | 资源 + API + Repository 强授权 |
| 用 `loadDeployment` 代替迁移 | 单独 migration job |
| 把扩展当安全沙箱 | 不可信代码外置 worker/sandbox |
| 忽略 `optionalMissing` | 在 plan、日志和运维界面明确展示 |
| 多实例共享内存状态 | 使用持久化 activation/health 状态 |
