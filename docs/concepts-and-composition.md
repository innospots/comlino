# Application、Component、Extension 与整合实践

本文回答四个问题：

1. 什么是 Application、Component、Extension？
2. 什么情况下应该定义它们？
3. 整合（composition）的意义是什么？
4. 在 Comlino 中如何落地整合？

## 1. 一张图看懂关系

```text
Application（部署/运行单元，一个进程）
  ├─ Component A（Cordis 装配单元：DB、HTTP、IAM、审计...）
  ├─ Component B（业务领域服务）
  └─ Component C（扩展运行时）
        ▲
        │ 由 Extension 提供
Extension（独立交付/安装单元）
  ├─ Manifest
  ├─ Contribution（启动前声明：实体、迁移、资源、菜单、页面...）
  ├─ Component（运行阶段服务/路由）
  ├─ Migrations
  ├─ i18n / config
  └─ Pactor Modules（可选前端资源）

Package（npm 发布单元）
  ├─ 可以被 Application、Extension、其他 Package 引用
  └─ 不等于 Application，也不自动等于 Extension
```

四个概念不是一一对应：

- 一个 Application 包含多个 Component；
- 一个 Extension 可以提供多个 Contribution 和多个 Component；
- 一个 Component 可以来自框架、Console、Preset 或 Extension；
- 一个 Package 可以只提供契约、UI 资源或工具，不一定是 Extension；
- Contribution 不是运行组件，而是启动前的声明。

## 2. 什么是 Application

### 2.1 定义

Application 是**一个可部署、可启动的进程边界**：

- 一个 `applicationId`；
- 一个 `realm`（admin / portal / standalone）；
- 一个部署 `target`；
- 一个 Cordis `Context`；
- 一个冻结后的贡献快照；
- 一个组件图；
- 一个数据库身份；
- 至多一个 HTTP 监听器；
- 一套启动/readiness/drain/dispose 生命周期。

在代码中由 `ComlinoApplication` 表示。

### 2.2 什么情况下定义 Application

需要满足以下任一条件时，才定义一个 Application：

1. 需要一个独立部署包/进程；
2. 需要一个独立端口或独立 HTTP 服务；
3. 需要独立身份域（Admin 与 Portal）；
4. 需要独立数据库账号或独立数据库连接；
5. 需要独立的启动/停止/readiness 边界；
6. 需要独立选择 preset、扩展集合和配置 profile。

典型 Application：

| Application | 说明 |
|---|---|
| Admin 应用 | 运营身份域、运营 API、受控跨租户访问 |
| Portal 应用 | 终端用户身份域、自助租户、业务 API |
| Standalone 服务 | 无 Web 或独立集成服务 |
| Minimal 应用 | 只验证 Cordis 运行时，不加载 DB/HTTP |
| 测试应用 | 独立 SQLite/内存数据库的集成测试进程 |

### 2.3 什么情况下不要定义 Application

- 只是新增一个业务模块；
- 只是新增一组 API；
- 只是新增一个页面；
- 只是新增一个后台任务；
- 只是复用一段工具代码；
- 只是想给现有应用加一个领域服务。

这些情况应定义 Component、Contribution 或 Extension，而不是新建 Application。

> 一个进程只创建一个 Application。不要在一个 Application 内再创建第二个 Application。

## 3. 什么是 Component

### 3.1 定义

Component 是 **Cordis 的装配单元**，是运行期真正被 `ctx.use()` 的组件：

```ts
interface ComlinoComponentDefinition {
  id: string
  version?: string
  targets?: Realm[]
  provides?: string[]
  inject?: string[]
  priority?: number
  apply(ctx: Context): void | cleanup | Promise<void | cleanup>
}
```

Component 的职责是：

- 注册/提供 service；
- 声明依赖；
- 执行初始化；
- 注册 API 路由；
- 注册定时任务/事件订阅；
- 返回 cleanup，参与逆序释放。

### 3.2 什么情况下定义 Component

需要以下能力时定义 Component：

1. 需要向 Cordis Context 提供 service；
2. 需要 `inject` 其他 service；
3. 需要启动/停止生命周期；
4. 需要注册 API、任务、订阅或资源；
5. 需要按 target 选择性装配；
6. 需要失败时回滚/释放。

典型 Component：

- `core.logging`、`core.i18n`、`core.security`、`core.database`
- `service.api`、`service.http`
- `console.iam`、`console.audit`
- 扩展的 `dist/component.js`

### 3.3 什么情况下不要定义 Component

- 只是纯类型/常量/函数：放 Package 或普通模块；
- 只是静态 YAML 页面：放 Pactor Module；
- 只是数据库迁移：放 Extension 的 `migrations/`；
- 只是启动前资源/菜单声明：放 Contribution；
- 只是一个 DTO/Mapper：普通代码即可。

> Component 不是发布单元。一个 Extension 可以包含多个 Component；一个 Component 也可以由框架或 Preset 提供，而不是 Extension。

## 4. 什么是 Extension

### 4.1 定义

Extension 是**独立开发、版本化、打包、安装和启用的交付单元**：

```text
extension.yaml
package.json
dist/contributions.js
dist/component.js
migrations/{sqlite,mysql,postgresql}/
config/{schema.json,defaults.yaml}
resources/i18n/
module/ 或 frontend.modules
```

它回答的是“这个业务能力如何独立交付给多个应用”，而不是“这个进程如何启动”。

四个配置文件的分工、必填字段、影响范围和一致性检查见
[`extension-package.md`](extension-package.md)。用 `comlino extension explain <dir>`
可以直接查看一个源码目录的解析结果。

### 4.2 什么情况下定义 Extension

需要以下任一条件时定义 Extension：

1. 业务能力需要独立 Git 仓库/版本/发布；
2. 需要安装到多个应用，而不是只服务一个应用；
3. 需要自己的实体、迁移、配置、i18n；
4. 需要贡献资源、菜单、页面、设置、字典；
5. 需要 optional dependency、版本兼容和安装计划；
6. 需要独立升级/停用/卸载；
7. 需要前后端一起交付（fullstack extension）。

典型 Extension：

- `example.customer`：CRM 客户领域；
- `example.profile`：用户资料扩展；
- 只提供 UI 的 Pactor Module 包；
- 只提供后端能力的服务扩展。

### 4.3 什么情况下不要定义 Extension

- 只是当前应用内部的一个小函数；
- 只是一次性脚本；
- 只是共享类型（放 Package）；
- 只是当前应用专用、不需要独立版本/安装的代码（可作为本地模块，但仍建议使用同一契约）；
- 需要不可信代码隔离（Extension 是可信进程内代码，不是沙箱）。

> 本地 `modules/customer` 和外部安装的 ZIP 扩展使用同一 Manifest/Contribution/Component 契约；区别只是交付方式。

## 5. Contribution、Package、Pactor Module 的位置

| 概念 | 作用 | 是否运行期组件 |
|---|---|---|
| Application | 部署/进程/生命周期边界 | 否 |
| Component | Cordis 装配与运行 | 是 |
| Extension | 独立交付/安装单元 | 可包含多个 Component |
| Contribution | 启动前声明（实体/迁移/资源/菜单/页面...） | 否 |
| Package | npm 发布单元（契约/UI/工具） | 不一定 |
| Pactor Module | 前端资源装配单元 | 否（服务端只加载 YAML） |

一个 Extension 通常同时包含：

```text
Contribution（启动前声明）
  + Component（运行期服务/路由）
  + Migrations
  + Config/i18n
  + Pactor Module（可选）
```

## 6. 如何选择：决策表

| 你的需求 | 应该定义 |
|---|---|
| 新增一个可独立部署的服务/端口/身份域 | Application |
| 新增数据库/日志/HTTP/缓存等运行能力 | Component |
| 新增一个领域服务、Repository、API 组 | Component + Contribution |
| 新增一个可安装到多个应用的业务产品 | Extension |
| 新增一个纯类型/契约库 | Package |
| 新增前端页面资源 | Pactor Module（可属于 Extension） |
| 新增实体/迁移/资源/菜单/页面声明 | Contribution |
| 只是给现有应用加一个内部函数 | 普通模块，不需要 Component |
| 需要不可信代码隔离 | 独立 sandbox/worker，不是 Extension |

## 7. 整合的意义

整合不是“把代码放在一起”，而是把**交付单元**装配成**运行单元**：

```text
Extension（独立交付）
  → Contribution（声明能力）
  → Component（运行能力）
  → Application（部署/生命周期）
```

整合带来的价值：

1. **不 Fork 框架**：业务扩展不复制主工程。
2. **不改 main.ts**：安装扩展不需要手工加路由、菜单、权限、YAML。
3. **统一安全边界**：所有 API 走同一个 ApiRegistry、AuthN/AuthZ、审计、脱敏。
4. **统一生命周期**：贡献冻结、组件排序、异步启动、readiness、drain、逆序释放。
5. **独立发布**：扩展可独立版本、安装、升级、停用；应用只选择启用集合。
6. **多端复用**：同一扩展可按 target 装配到 Admin/Portal/Standalone。
7. **可测试**：Contribution/Component/Extension 可分别做单元、契约、集成测试。
8. **可诊断**：重复 ID、未知依赖、依赖环、缺失 service 都在启动前失败。

## 8. 整合实践：从零到可运行

### 步骤 1：确定 Application 边界

```text
Admin 进程：realm=admin, target=admin, port=8081, ADMIN_AUTH_KEY
Portal 进程：realm=portal, target=portal, port=8082, PORTAL_AUTH_KEY
共享：同一物理数据库，不同 DB 账号/身份域
```

### 步骤 2：选择 Preset

```ts
import { createAdminPreset } from '@comlino/admin'
import { createPortalPreset } from '@comlino/portal'

const adminPreset = createAdminPreset({ applicationId: 'example-saas', listen: true })
const portalPreset = createPortalPreset({ applicationId: 'example-saas', listen: true })
```

Preset 已经包含：

- Console/Admin/Portal 领域组件；
- Contribution source；
- entities；
- api/web/http 组件；
- HTTP after/priority 顺序。

### 步骤 3：定义扩展 Contribution

`dist/contributions.js` 只做声明：

```js
export function contribute(registrar) {
  registrar.entities([CustomerEntity])
  registrar.migrations('./migrations')
  registrar.resources([
    { code: 'crm.customer:list', labelKey: 'crm.customer.list', scope: 'tenant', targets: ['portal'] }
  ])
  registrar.navigation([
    { code: 'crm.customer', labelKey: 'crm.nav.customer', resource: 'crm.customer:list' }
  ])
  registrar.pages([
    { id: 'example.customer.list', moduleId: 'example.customer-ui', resource: 'crm.customer:list', targets: ['portal'] }
  ])
}
```

禁止在 `contribute()` 中连接数据库、启动定时器或发外部请求。

### 步骤 4：定义扩展 Component

`dist/component.js` 注册运行期服务/路由：

```js
function component(ctx) {
  const api = ctx.get('api')
  const service = new CustomerService(ctx.get('database'))

  api.register({
    id: 'crm.customer.list',
    method: 'GET',
    path: '/api/crm/customers',
    access: { type: 'resource', resource: 'crm.customer:list', scope: 'tenant' },
    handler: (request) => service.page(request.authorization, request.query)
  })
}
component.inject = ['database', 'api']
export default component
```

### 步骤 5：安装、启用、计划、应用

```bash
comlino extension install ./customer.zip
comlino extension enable example.customer --target portal
comlino extension plan --out plan.json
comlino extension apply plan.json
```

安装只写不可变制品；enable 修改期望状态；plan 无副作用；apply 更新 lock；生产环境由受控部署任务执行。

### 步骤 6：启动前加载 Deployment

```ts
import { loadDeployment } from '@comlino/extensions'

const deployment = await loadDeployment({
  root: process.cwd(),
  target: 'portal',
  database: config.database?.driver ?? 'sqlite'
})
```

返回：

- `artifacts`：依赖顺序的已安装扩展；
- `sources`：ContributionSource；
- `components`：运行组件；
- `warnings` / `optionalMissing`。

### 步骤 7：创建 Application

```ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService } from '@comlino/core/config'

const app = new ComlinoApplication({
  applicationId: 'example-saas',
  realm: 'portal',
  target: 'portal',
  config: new ConfigService(config, appRoot),
  sources: [portalPreset.source, ...deployment.sources],
  components: [...portalPreset.components, ...deployment.components],
  core: {
    database: { entities: portalPreset.entities },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})
await app.start()
```

### 步骤 8：迁移与启动分离

```text
配置校验
  → comlino db migrate（migration owner）
  → 启动 Admin/Portal Application
  → readiness 通过后切流
```

生产启动不执行破坏性 DDL。

### 步骤 9：验证

```text
单元测试：Component/Service
契约测试：Repository/API/权限
集成测试：Application + SQLite + 扩展安装
安全测试：跨租户、越权、审计、脱敏
生命周期测试：启动失败、drain、逆序释放、重复贡献
```

## 9. 多扩展组合示例

```text
Application: Portal
  ├─ @comlino/console（公共领域）
  ├─ @comlino/portal（自助租户/身份）
  ├─ example.customer（CRM）
  └─ example.profile（用户资料，optional）
```

- 扩展之间通过公开 Service/事件/API 协作；
- 不跨领域 JOIN、不跨领域外键、不访问其他扩展私有表；
- optional 依赖缺失时显式降级，不静默提升为必需；
- 一个应用每个扩展只允许一个版本；
- 停用前检查反向依赖。

## 10. 常见反模式

| 反模式 | 正确做法 |
|---|---|
| 在 `main.ts` 手工加业务路由 | 扩展 Component 通过 `ctx.api.register()` |
| 每个小功能建一个 Application | 建 Component/Extension |
| 每个工具函数建一个 Extension | 普通 Package/模块 |
| Extension 直接注册 Fastify 路由 | 使用 ApiRegistry |
| Component 直接访问其他领域表 | 通过公开 Service/API |
| 把用户生成代码当 Extension 进程内运行 | 外置 sandbox/worker |
| 启动时自动迁移/联网安装 | 独立 migration job/受控部署 |
| 在全局 Context 存请求用户/租户 | 每请求 Scope/AuthorizationContext |
| 用菜单隐藏代替 API 授权 | API + Repository 强制授权 |
| 一个 Extension 同时承担多个业务产品 | 拆分独立扩展 |

## 11. 结论

- **Application** 解决“如何部署和运行”；
- **Component** 解决“运行期如何装配和释放”；
- **Extension** 解决“业务能力如何独立交付和安装”；
- **Contribution** 解决“启动前声明哪些能力”；
- **Package** 解决“代码如何复用/发布”；
- **Pactor Module** 解决“前端资源如何装配”。

整合的意义是：

> 让业务能力以 Extension 独立交付，以 Contribution 声明，以 Component 运行，由 Application 统一装配生命周期、安全、权限、日志、审计和部署边界。

相关文档：

- [`docs/application-runtime.md`](application-runtime.md)
- [`packages/core/README.md`](../packages/core/README.md)
- [`packages/extensions/README.md`](../packages/extensions/README.md)
- [`packages/console/README.md`](../packages/console/README.md)
