# 17 最佳实践示例：企业业务工作台

主验收工程拆分为 `examples/admin` 与 `examples/multi-tenant-portal`（以及 personal/workspace/project 变体），再用独立 CRM 扩展验证安装。示例必须真正实现前后端，不只 API mock；本设计包附工程骨架与最小 DSL/契约供开发，实际端到端运行是后续验收目标。

```text
examples/
  admin/src/server/{main.ts,yaml/}
  admin/src/web/{main.tsx,styles/}
  multi-tenant-portal/src/server/{main.ts,yaml/}
  multi-tenant-portal/src/web/{main.tsx,styles/}
  {admin,*portal}/config/application.yaml
  modules/customer/{src,module/yaml,migrations,extension.yaml}
  config/{extensions.yaml,extensions.lock.yaml}
  database/seed.ts
  tests/{customer.contract,realm-isolation,tenant-isolation,extension-install}.test.ts
  tests/e2e/
  data/ package.json pnpm-workspace.yaml
```

## 示例功能及用户流程
Admin：运营登录、用户/角色/资源、租户列表详情、受控停用、跨租户客户统计、审计、扩展状态。Portal：注册、自动创建租户或邀请加入、租户切换、成员/角色/权限、字典、设置、客户列表/详情/新增/修改/停用、文件附件（启用 file 时）。管理员只用公共页面包，不重复实现 IAM。准备两个租户 A/B，各一管理员和普通成员；同一用户在 A、B 不同角色；可选 workspace 1/2，验证数据过滤。测试种子仅 dev/test，随机或环境提供测试密码，不生产复用。

## CRM 扩展
`example.customer` 独立交付，服务端实体 `CustomerEntity extends TenantEntity`，字段 name, customerType, status, description；Repository 继承 TenantRepository，服务实现 activate/disable 等业务操作。资源 `crm.customer:list/read/create/update/disable/export` 与运营 `crm.customer:operate`（示例约束），默认不授予普通成员。业务 `create` 根据可信授权 scope 填充租户和审计字段，`update` 白名单；业务唯一性可按 tenant + normalized name，索引 tenant/status/id。运营查询独立 OperationsContext，不复用普通 tenant scope。

|Method|路径|权限|数据规则|
|---|---|---|---|
|GET|/api/crm/customers|crm.customer:list|授权范围分页|
|GET|/api/crm/customers/:id|crm.customer:read|id+scope|
|POST|/api/crm/customers|crm.customer:create|归属自动填充、事务审计|
|PATCH|/api/crm/customers/:id|crm.customer:update|字段白名单、scope|
|POST|/api/crm/customers/:id/disable|crm.customer:disable|业务状态校验|
|GET|/api/crm/customers/export|crm.customer:export|相同 row/field policy|
|GET (Admin)|/api/operations/crm/customers|crm.customer:operate|明确目标租户及运营授权|

页面：Pactor Module 客户列表/详情/表单，导航贡献关联 `crm.customer:list`，按钮使用对应权限，直接页面访问独立校验。页面资源在 module/yaml 由服务端加载，app 自有页面在 src/server/yaml。前端使用相对 API 路径。

```mermaid
sequenceDiagram
  participant U as Portal user
  participant P as Pactor runtime
  participant H as API service
  participant A as Authorization
  participant C as CustomerService
  participant D as ScopedRepository
  U->>P: Create customer
  P->>H: POST /api/crm/customers
  H->>A: Authorize resource and tenant scope
  A-->>H: AuthorizationContext
  H->>C: create(context, validated DTO)
  C->>D: insert with tenant and audit fields
  D-->>C: committed entity + critical audit
  C-->>H: safe DTO
  H-->>P: Result + requestId
```

## 开发与发布
启动顺序：配置验证→ SQLite 初始化/迁移（统一）→ seed→ Admin :8081→ Portal :8082；同端 Vite middleware HMR。生产 `build` 生成 admin/portal 两个 tar.gz 和一次性迁移产物；两端环境分别配置 DB 账号、共享 DB 名称、独立 auth keys。使用 MySQL 和 PostgreSQL 两个 test profile 重跑相同测试。

## 独立安装及组合验收
将 customer 源码打包为 ZIP/TGZ，在不含 customer 源码的目标应用通过 install/enable/plan/apply 安装；另用 git tag/commit 及 npm 制品重试。无需改主入口、手工加路由、权限、菜单或复制 YAML；停用后导航/路由不可访问、数据保留。再增加 knowledge-demo（文档元数据）、agent-builder-demo（引用发布能力与知识查询接口）、reporting-demo（受限统计）三个轻量插件，测试 optional dependency、依赖停止协调、跨插件公开服务、数据范围与密钥引用；不实现完整知识/Agent/报表产品。
