# 08 数据库无关、实体继承与持久化

## 技术决策
首选 MikroORM（G0 通过后冻结版本）。使用 Mapped Superclass，不使用单表继承 discriminator 或父子表 JOIN；领域基础实体 class 可继承映射，ORM 不是具体数据库绑定。若 PoC 失败才重新 ADR 评估 TypeORM/Kysely；不同时维护两套访问框架。Core 的 database 子路径承载 ORM，其他子路径不加载驱动。所有官方基础领域及可移植业务扩展通过 SQLite/MySQL/PostgreSQL 同一套契约测试。

|环境|驱动|策略|
|---|---|---|
|dev|SQLite 文件|本地默认；无需 Docker/数据库服务|
|unit|SQLite 内存或临时文件|单连接，不代替真实库集成|
|test|MySQL、PostgreSQL|CI 双矩阵，真实数据库|
|prod|MySQL 或 PostgreSQL|配置选择，独立 DB 账号|

SQLite 两个应用同主机共享绝对文件路径；WAL + busy_timeout（例 5000ms），单写者、短事务，不用网络文件系统，迁移在两端启动前执行。选择已修复已知漏洞的 SQLite 版本，测试并发 busy/retry，备份使用安全备份 API 而不是只拷贝活动主文件。数据库差异不能用 SQLite 测试掩盖。H2 不作为 Node 原生数据库。

## 数据库命名与权限
单库统一前缀 `adm_`, `ptl_`, `cm_`, `crm_`, `kb_` 等；Postgres 单 schema（部署固定配置），MySQL 单 database，SQLite 同一文件。前缀不承担权限。生产使用 migration owner、admin_runtime、portal_runtime 三类角色；应用不使用 owner/superuser；表及必要列 grant 由表目录与访问矩阵生成并校验。Portal 无 Admin 表访问权限；Admin 只获授权的 Portal 表/列（必要时 view），不读取凭据；普通运营权限与 DB 账号权限两层叠加。每个进程每个 DB 身份一个 ORM/pool（SQLite 单连接）；不同进程不能共享内存 pool。容量预算 sum(replica × pool.max) + maintenance < DB limit；默认建议 max=10，实测调整。RLS 可作为 Postgres 额外防线，不是跨库必需。

## 继承与表定义
```mermaid
classDiagram
  BaseEntity <|-- AuditableEntity
  AuditableEntity <|-- AdminEntity
  AuditableEntity <|-- OwnedEntity
  AuditableEntity <|-- TenantEntity
  TenantEntity <|-- WorkspaceEntity
  WorkspaceEntity <|-- ProjectEntity
  WorkspaceEntity <|-- DocumentEntity
```
|基类|字段|
|---|---|
|BaseEntity|id, createdAt, updatedAt|
|AuditableEntity|createdBy, updatedBy（服务身份可用，匿名明确）|
|AdminEntity|运营归属，必要 applicationId|
|OwnedEntity|ownerType, ownerId，按归属政策|
|TenantEntity|tenantId|
|WorkspaceEntity|workspaceId|
|ProjectEntity|projectId|
基类抽象无表；软删除、version 乐观锁、status、attributes、排序和树按需组合，不强制所有表都带。ID 应用生成 UUID，UTC 日期统一精度；数据库映射字段 snake_case，TypeScript camelCase。金额固定精度/最小单位，BIGINT/Decimal 映射明确，JSON 使用 codec，枚举 string；所有必需查询避免专有 JSON 操作、RETURNING、Upsert 语法、锁机制差异散落。大小写与唯一性规则明确（如 email normalized），测试 collation、null、时间、长文本。数据库特有增强必须可降级或声明兼容子集。

## Repository 契约
`BaseRepository<T>` 是请求级 Scoped Repository，提供通用安全 CRUD/page 并接收授权服务签发的 AuthorizationContext；Tenant/Workspace/Project Repository 约束所有读写/统计/导出。创建从可信上下文填充 tenantId/workspaceId/createdBy；更新字段白名单，禁止普通 DTO 改 id/归属/创建信息；查询结构 AND 必需 scope 与业务过滤，禁止用户 OR 覆盖范围。批量要求全部匹配或事务失败，不能默默部分更新。`OperationsRepository` 为专用受审计的运营方法，不提供 ignoreTenant 标志。Repository 继承不自动形成安全边界：禁止业务直接获取 raw EM；自定义查询必须通过显式 scope predicate 及回归测试。乐观锁检查受影响行数。

```ts
// 设计契约；ORM 具体装饰器 import 由 G0 锁定
@Entity({ tableName: 'crm_customer' })
class CustomerEntity extends TenantEntity {
  @Property({ type: 'string', length: 128 }) name!: string;
}
class CustomerRepository extends TenantRepository<CustomerEntity> {}
// 领域服务传授权决策，而非信任 header
await repo.findById(authz, customerId);
```

## 请求级 EM 与事务
一个进程一个 ORM 实例；请求/任务级 EM fork（复用 pool，不复用 identity map），AsyncLocalStorage 仅传播，关键 Service 显式传 AuthorizationContext。事务 `ctx.database.transaction(authz, fn)` 传 tx context 给所有同库领域服务；默认 REQUIRED（已有事务加入），不提供默认 REQUIRES_NEW；嵌套回滚标记，外部网络/长任务禁止在 DB tx 持有。事务后事件由 afterCommit 或可靠 outbox 发送。业务成功关键审计同事务写；失败审计独立事务。关闭 request EM 与资源，WS/SSE 每次操作独立 EM，不持有长事务。

## 迁移
实体共用，但 ORM 生成 SQL 按方言分目录维护 `migrations/{sqlite,mysql,postgresql}`；统一 logical migration ID、变更意图和测试，不要求 SQL 相同。`cm_extension_migration(extension_id,migration_id,dialect,checksum,status,applied_at)` 唯一 (extension_id,migration_id,dialect)。单独 `db migrate` 统一收集所有扩展并按依赖排序，锁定数据库迁移任务（SQLite 本地锁、MySQL/PG 原生/部署锁），执行后校验实际结构；生产启动只校验 schema 兼容版本，禁止 schema update 自动破坏性修改。历史文件不可编辑；新增 migration 修正；MySQL DDL 可能非原子，部分失败标 DIRTY，人工修复。开发 seed 幂等；生产不自动创建默认弱密码管理员。迁移版本检查不假设每个应用均开启所有扩展（共同 schema catalog）。切换驱动不是迁移现有数据，数据迁移另行工具。

## 数据验收
三数据库同一 CRUD、事务回滚、唯一性、分页、审计字段、身份域、租户/空间隔离、聚合、软删/乐观锁、并发写。测试双端同库、Admin 限制列、Portal 拒绝 Admin 表、迁移只执行一次、新旧版本兼容、停用不删表。生产连接池、真实并发及备份恢复测试不能用 SQLite 替代。
