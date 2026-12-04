# 03 Cordis 组件装配与贡献机制

## 原则
用 Cordis 的 Context、Service、inject、事件、effect/fiber 生命周期；Comlino 仅提供应用级配置、贡献注册、阶段编排和诊断。不要另建 DI 容器、事件总线或插件运行时。Cordis 近期版本有 API 变动，`ctx.use`/`ctx.plugin` 与 dispose 的精确签名在 G0 锁定，业务扩展只能依赖框架公开的注册契约与约定版本的 Cordis。

## 组件契约
组件的 Service key 唯一，多提供者能力用贡献集合（不能覆盖单实例 service）。组件显式 inject 必需服务；可选依赖必须有降级分支。运行时依赖以原生 inject 为准，Manifest 只表达交付依赖。禁止 service locator 作为权限绕过。

启动前贡献入口 `contribute(registrar)` 是纯定义收集（可信代码 import，但不连接 DB、不启动任务、不注册外部副作用）；运行入口 `apply(ctx, config)` 是 Cordis component；后端实体和迁移在前者收集，业务 service 在后者注册。贡献项带 extensionId/componentId/target/version，注册返回 disposer 或由应用阶段管理冻结快照。禁止不同插件覆盖同一 ID；显式覆盖仅允许导航或页面等支持的类型，安全权限、实体和接口不能静默覆盖。

|贡献|唯一键|激活/释放规则|
|---|---|---|
|实体、迁移|物理表名、extensionId/migrationId|启动前冻结；变更重启|
|API|method + normalized path|监听前注册；变更重启|
|资源|appId + realm + code|与接口/页面核对，启动冻结；停用标 inactive|
|状态码|命名空间.code|启动检查重复及语言键|
|设置/字典|namespace.key + scope|定义与值分离；保留用户配置|
|页面/模块|moduleId/pageId|服务端注册；DSL 受控刷新，客户端 JS 需 build|
|日志、缓存等服务|service key|provider 负责自身连接；使用者不得关闭共享服务|
|任务/事件/监听|owner + id|生命周期绑定，停止时取消和等待|
|存储/密钥/认证 provider|provider key|配置选择，安全 provider 变更重启|

## 应用阶段
```mermaid
flowchart TD
  A[Read config and lock] --> B[Verify artifact digests and compatibility]
  B --> C[Collect definitions in dependency order]
  C --> D[Freeze entity and migration catalog]
  D --> E[Start infrastructure components]
  E --> F[Check schema compatibility / initialize ORM]
  F --> G[Mount domain and service components]
  G --> H[Freeze routes/resources/pages; sync catalog]
  H --> I[Validate security and module graph]
  I --> J[Listen and mark ready]
  J --> K[Drain on stop]
  K --> L[Dispose consumers then providers]
```
生产迁移由外部任务提前完成；开发 CLI 先迁移后启动两个 app。收集阶段如果失败不得进入监听。就绪需所有必需组件健康，不以 import 成功代替就绪。停止先 readiness false，拒绝新业务，取消/等待任务和流（有上限），按逆依赖顺序释放组件，再关闭 ORM/pool、日志 flush。资源实际所有者负责 cleanup，幂等；超时记录并退出非零。组件自有事件订阅/定时器用 Cordis effect 绑定，具体异步释放语义在 G0 验证。

## 扩展点公共接口草案
`ctx.database`、`ctx.logging`、`ctx.i18n`、`ctx.config`、`ctx.api`、`ctx.identity`、`ctx.authorization`、`ctx.resources`、`ctx.settings`、`ctx.dictionary`、`ctx.navigation`、`ctx.files`、`ctx.cache`、`ctx.scheduler`、`ctx.secrets`、`ctx.audit`；以 package subpath 导出契约及 Cordis 类型扩展。`registrar.entities() / migrations() / statusCodes() / messages() / resources() / settings() / dictionaries() / modules()` 为启动前贡献；`ctx.api.register()` 为装配阶段运行注册。示例签名见 reference/extension-contract.ts，全部是拟定 API。

## 运行时变化策略
可在线修改字典值、菜单、设置、翻译、兼容 DSL（原子换快照、重新校验权限）；仅在组件本身支持可取消资源时热启停任务/订阅。新增实体、路由、认证 provider、客户端 JS、依赖版本默认整应用重建或重启。不要假定 Fastify listen 后可注册路由。插件停用后清除资源注册、菜单、缓存及订阅；进程内 ESM 模块不能保证真正卸载，重启为安全基线。
