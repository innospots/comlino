# 02 Monorepo、Package 与工程规范

```text
comlino/
  packages/{base,core,service,console,admin,portal,web,extensions,cli}/
  packages/{ui-shared,ui-console,ui-admin,ui-portal}/
  extensions/                 # 可选官方适配，如 Redis、S3、OIDC、Vault
  examples/                   # 可运行验收应用
  templates/                  # CLI 生成模板
  schemas/                    # 机器可验证配置
  tests/                      # 契约、生命周期、安全、数据库、e2e
  docs/ skills/ scripts/
  package.json pnpm-workspace.yaml tsconfig.base.json pnpm-lock.yaml
```

|Package|职责和公开子路径|
|---|---|
|base|status, exception, response, query, identity, scope, i18n, logging, events；纯 TS，浏览器可用|
|core|runtime, config, database, entity, repository, scope, logging, i18n, security, storage, cache, scheduler, events|
|service|api, http, stream, websocket, transfer, context, security, validation, exception, observability, openapi|
|console|identity, iam, resource, navigation, dictionary, settings, tenant, membership, organization, workspace, project, audit, file；领域实现及公共接口|
|admin|运营策略、Portal 数据运营服务、扩展操作入口；不依赖 portal|
|portal|注册、租户创建、成员邀请、上下文选择；不依赖 admin|
|web|host, vite, pactor, resources, modules；通过服务契约取菜单权限|
|extensions|source, validate, store, resolve, plan, activate, lifecycle, migration coordination|
|ui-*|Pactor 模块资源与可选客户端代码，不依赖服务端实现|
|cli|create, generate, dev, check, build, pack, db, extension, start, doctor|

不单设 Domains、Contracts、Runtime、Database Package；按功能目录及 subpath exports 提供稳定导出。数据库驱动/可选原生依赖允许例外独立包或 optional peer，不能因为 import logging 就加载三个数据库驱动。Base 不依赖 Node-only API（ID 生成实现放 Core）。Core 不依赖 Service/Console。Service 对认证/授权/审计使用端口，Console 实现，Web 对导航和权限也是端口，不强依赖 Console。Extensions 只依赖公共契约与装配端口，不反向依赖 Admin。CLI 编排，不另建运行内核。

```mermaid
flowchart TD
  Admin --> Console
  Portal --> Console
  Console --> Service
  Console --> Core
  Web --> Service
  Extensions --> Core
  Service --> Core
  Core --> Base
  Core --> Cordis
  UI[UI packages] --> Base
  UI --> Pactor
  CLI --> Extensions
```
箭头表示编译依赖；UI 与对应领域通过 API 契约协作。允许 Console 公共 endpoint 依赖 Service 接口注册能力，Service 不能反向 import Console。

## 源码组织
简单领域扁平组织 `customer.entity.ts`, `customer.repository.ts`, `customer.service.ts`, `customer.endpoint.ts`, `customer.contract.ts`, `component.ts`, `index.ts`。复杂领域再划分子目录。组件按实际功能导出，不强制继承 Service。公共技术能力用 Cordis 服务/函数；领域实体和 Repository 可继承。禁止空目录、无消费者抽象、循环依赖、全局可变请求状态、顶层 import 的副作用。

## 工具与构建
TS strict、ESM、NodeNext 服务端，浏览器 Bundler 模式；禁止 any（受控适配边界说明）、跨 package src 深引用。公共 API 生成 .d.ts。tsc/构建工具产出服务端 JS；Vite 只构建客户端；服务端 YAML/迁移/语言包独立复制。pnpm lockfile 提交，CI frozen lockfile，统一版本 catalog 或 overrides 防止 Cordis/MikroORM/Pactor/React 多实例。依赖许可和 SBOM 检查。构建目标 OS/arch 尤其 SQLite native addon 必须匹配。环境基线在 PoC 锁定精确版本后生成版本矩阵。

## 最佳应用工程
```text
my-saas/
  apps/admin/{src/server/main.ts,src/server/yaml/,src/web/,index.html,config/,package.json}
  apps/portal/{src/server/main.ts,src/server/yaml/,src/web/,index.html,config/,package.json}
  apps/*/config/bootstrap/{roles.yaml,users.yaml}   # 可选启动初始化
  packages/
    <domain>-core/             # entity / DB / domain service / migration，跨 realm
    <domain>-portal/           # portal endpoint/pages/client，依赖 core
    <domain>-admin/            # admin endpoint/pages/client，依赖 core
    <domain>-workbench/        # 可选纯 DSL 页面包
  extensions/                  # 安装产物，gitignore
  config/{extensions.portal.yaml,extensions.admin.yaml,extensions.*.lock.yaml}
  database/                    # 部署迁移编排和 seed
  data/ logs/ release/ tests/
  package.json pnpm-workspace.yaml
```

依赖方向：`profile-portal -> profile-core`、`profile-admin -> profile-core`；
portal/admin 不互相依赖。apps 只提供运行壳、菜单、登录页和公共页面，业务代码全部在
packages。一个领域包必须支持独立打包；同一领域可拆为 core/portal/admin 多个发布包，
每个包一个 extension manifest 和一个前端 Pactor Module。

启动初始化可选：`apps/<realm>/config/bootstrap/roles.yaml` 与 `users.yaml`。文件存在时
由 `@comlino/admin` / `@comlino/portal` 的 bootstrap API 幂等创建角色、用户和绑定；
不存在时跳过。Admin 角色是 system scope；Portal 角色是 tenant scope，绑定到每个初始化
用户的个人 Tenant。生产禁用示例账号或改为外部凭据。

## 代码审查
禁止业务直接访问 Fastify 实例注册路由、ORM 全局 EM、裸连接、其他领域内部实现、未经保护的 storage/secret。通过 ESLint import 限制、dependency-cruiser 或等价工具、契约测试发现违规（不宣称可以防住恶意进程内代码）。框架开发优先增量：每个能力至少一个 Example 消费者。
