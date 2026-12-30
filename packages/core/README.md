# @comlino/core

## 功能

Cordis 运行时与技术能力核心。一个 Core 实例负责：

- 应用启动、贡献收集/冻结、组件装配、readiness、drain 和逆序释放；
- 配置加载与校验、Pino 日志/ALS 上下文、i18n 消息目录；
- 数据库/ORM、实体基类、`DataRepository`/Scoped Repository、数据域元数据与校验、迁移；
- 加密、密码哈希、Token、Secret、脱敏与字段策略；
- 缓存、对象存储、调度器、并发执行器、进程内事件/Outbox 端口。

Core 不包含业务领域；Console/Admin/Portal 通过 Cordis 服务和贡献接入。

## 公共子路径

| 子路径 | 用途 |
|---|---|
| `@comlino/core/runtime` | `ComlinoApplication`、`bootstrapApplication`、贡献注册、readiness、组件生命周期 |
| `@comlino/core/config` | YAML + profile overlay + 环境变量覆盖、Schema 校验、`${ENV}` 插值、Secret ref |
| `@comlino/core/logging` | Pino、scoped Logger、ALS 请求上下文、强制脱敏、内存 sink |
| `@comlino/core/i18n` | 消息目录、locale 回退、状态码消息完整性检查 |
| `@comlino/core/database` | MikroORM 初始化、`DatabaseService`（`repository`/`globalRepository`/`runAsSystem`）、实体、`DataRepository`、Scoped Repository、实体数据域元数据、迁移 |
| `@comlino/core/id` | 3 位业务前缀 + 12 位 Base36 Snowflake 主键生成、解析与实体前缀校验 |
| `@comlino/core/entity` | `BaseEntity`、`AuditableEntity`、`TenantEntity`、`WorkspaceEntity`、`ProjectEntity` 等 |
| `@comlino/core/repository` | 兼容的 Scoped Repository：`BaseRepository`、`TenantRepository`、`WorkspaceRepository`、`ProjectRepository`、`OperationsRepository`、`BoundaryRepository`（`DataRepository` 从 `@comlino/core/database` 导出） |
| `@comlino/core/scope` | 复用 Base 的 Scope 解析、key、父子包含与租户边界工具 |
| `@comlino/core/security` | AES-256-GCM、Argon2id、Token、Secret、脱敏、字段策略 |
| `@comlino/core/cache` | 命名空间/TTL/版本失效内存缓存 |
| `@comlino/core/storage` | 本地对象存储、原子写、Range、路径穿越防护 |
| `@comlino/core/scheduler` | 定时/单次任务、single-flight、取消、Lease |
| `@comlino/core/events` | 进程内事件 Facade、Outbox 端口 |
| `@comlino/core/installed` | 构建期模块/客户端指纹校验 |
| `@comlino/core`（根） | 全部公共导出，包括 `Executor` |

## 源码模块与导出清单

### runtime

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `runtime/application.ts` | 应用装配根：Cordis Context、贡献 freeze、组件图、ready/drain/dispose | `ComlinoApplication`、`ApplicationOptions`、`ApplicationDiagnostics`、`ApplicationPhase` |
| `runtime/bootstrap.ts` | 一次性加载配置、创建应用、收集来源并启动 | `bootstrapApplication()`、`BootstrapOptions` |
| `runtime/contributions.ts` | 启动前纯声明收集；重复/冲突检测；目标过滤；冻结快照 | `ContributionRegistry`、`ContributionRegistrar`、`ContributionSource`、`ContributionSnapshot`、`ResourceDefinition`、`SettingDefinition`、`DictionaryDefinition`、`ModuleContribution`、`NavigationContribution`、`PageContribution`、`MessageContribution` |
| `runtime/core-components.ts` | 组合各技术模块的 `component.ts`，注入配置和已冻结贡献 | `createCoreComponents()`、`ComlinoComponentDefinition`、`CoreComponentOptions` |
| `runtime/readiness.ts` | 显式 readiness 检查与 draining 标记；critical 失败 fail closed | `ReadinessService`、`ReadinessCheck`、`ReadinessReport` |
| `runtime/context.ts` | Cordis `Context` 服务类型增强与 `comlino/*` 生命周期事件 | Context augmentation、事件类型 |
| `runtime/index.ts` | Runtime 公共入口 | 上述 runtime 导出 |

### id

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `id/index.ts` | 62-bit Snowflake + 12 位 Base36 主键生成、解析、长度约束和实体前缀启动校验 | `SnowflakeIdGenerator`、`createId()`、`createEntityId()`、`parseEntityId()`、`entityIdTimestamp()`、`isEntityId()`、`assertEntityIdPrefixes()`、`ID_PREFIX_LENGTH`、`BASE36_ID_LENGTH`、`ENTITY_ID_VALUE_LENGTH`、`ENTITY_ID_MAX_LENGTH`、`SNOWFLAKE_*`、`DEFAULT_SNOWFLAKE_EPOCH`、`ParsedEntityId` |

### config

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `config/load.ts` | 配置读取、深合并、环境变量插值/覆盖、Ajv 校验、生产保护、路径解析 | `loadApplicationConfig()`、`ConfigService`、`ConfigError`、`deepMerge()`、`expandEnv()`、`applyEnvOverrides()`、`ApplicationConfig`、`DatabaseConfig`、`CorsConfig`、`ConfigLoadOptions`、`AppProfile`、`DatabaseDriver` |
| `config/application.schema.ts` | 内嵌 application JSON Schema，避免依赖仓库相对路径 | `applicationSchema` |
| `config/index.ts` | Config 公共入口 | 上述 config 导出 |

### logging

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `logging/index.ts` | Pino 结构化日志、ALS 上下文、强制脱敏、内存 sink | `LoggingService`、`ScopedLogger`、`LogContext`、`withLogContext()`、`currentLogContext()`、`sanitizeForLog()`、`MANDATORY_REDACT_PATHS`、`LoggingOptions` |

### i18n

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `i18n/index.ts` | 消息目录、locale 解析/回退、状态消息检查 | `I18nService`、`MessageCatalog`、`I18nOptions`、`flattenMessages()` |
| `i18n/defaults.ts` | 框架默认中英文消息与全部框架状态码 | `defaultMessages`、`allFrameworkStatuses()` |

### database / entity / repository

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `database/entity.ts` | Mapped Superclass 实体基类；抽象类不建表；scope 字段索引 | `BaseEntity`、`AuditableEntity`、`ApplicationScopedEntity`、`OwnedEntity`、`TenantEntity`、`WorkspaceEntity`、`ProjectEntity`、`SoftDeletableEntity`、`VersionedEntity`、`ENTITY_BASES` |
| `database/driver.ts` | SQLite/MySQL/PostgreSQL ORM 初始化与方言工具 | `createOrm()`、`Orm`、`AppEntityManager`、`EntityClassLike`、`OrmOptions`、`dialectOf()`、`quoteIdentifier()` |
| `database/service.ts` | 进程级 ORM、请求级 EM、REQUIRED 事务、rollback-only、数据域仓库入口与系统访问审计入口 | `DatabaseService`（`repository`/`globalRepository`/`runAsSystem`）、`TransactionControl`、`SystemAccessEvent`、`SystemScope` |
| `database/data-repository.ts` | 请求级/全局数据域仓库：按实体继承自动过滤、作用域字段服务端填充、字段白名单、乐观锁、软删除 | `DataRepository`、`DataRepositoryOptions`、`DataRepositoryAccess`、`DataFindOptions` |
| `database/entity-scope.ts` | 从实体继承推导数据域元数据并在启动期校验目录 | `entityScopeOf()`、`EntityScopeLevel`、`EntityScopeMetadata`、`validateEntityScopeCatalog()`、`EntityScopeCatalogEntry` |
| `database/repository.ts` | Scope 强制、行谓词、字段白名单、乐观锁、软删除；兼容旧 `AuthorizationContext` 调用方 | `BaseRepository`、`TenantRepository`、`WorkspaceRepository`、`ProjectRepository`、`OperationsRepository`、`BoundaryRepository`、`ScopeFieldMap`、`RepositoryOptions`、`BoundaryRepositoryScope`、`predicateToFilter()`、`scopeFilter()` |
| `database/migration.ts` | 方言迁移目录、checksum、迁移锁、DIRTY 状态 | `MigrationCatalog`、`MigrationRunner`、`MigrationError`、`MigrationSource`、`MigrationFile`、`MigrationRecord`、`MigrationRunOptions`、`MigrationRunResult`、`splitSqlStatements()`、`SqlDialect` |
| `database/component.ts` | 创建 ORM 并注册 `ctx.database`；schema 初始化完成后才暴露服务 | `databaseComponent()`、`DatabaseComponentOptions` |
| `database/length.ts` | 数据库字段长度规范：2 的幂、常量与启动校验 | `FIELD_LENGTH`、`FieldLength`、`isPowerOfTwo()`、`assertPowerOfTwoLengths()` |
| `database/index.ts` | Database 公共入口 | 上述 database/entity/data-repository/entity-scope/repository/migration/component/length 导出 |
| `scope/index.ts` | Core 的 Scope 公共入口，re-export Base 的纯 Scope 工具 | `Scope`、`ScopeType`、`parseScope()`、`scopeContains()`、`scopeKey()`、`tenantIdOf()`、`workspaceIdOf()`、`projectIdOf()`、`sameTenant()`、`scopeDepth()`、`describeScope()`、`SCOPE_TYPES` |

### security

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `security/crypto.ts` | AES-256-GCM、AAD、密钥版本/轮换、keyed digest | `CryptoService`、`KeyProvider`、`StaticKeyProvider`、`EnvironmentKeyProvider`、`KeyMaterial`、`CipherEnvelope`、`AadParts`、`encodeAad()` |
| `security/password.ts` | Argon2id 哈希/验证/rehash 检测 | `PasswordHasher`、`PasswordHash`、`PasswordHashOptions` |
| `security/tokens.ts` | 会话/API token 摘要、内部 HMAC token | `TokenService`、`TokenPair`、`TokenPayload` |
| `security/secrets.ts` | 按 purpose/scope 授权的 Secret 存储与回调解密 | `SecretService`、`InMemorySecretStore`、`SecretStore`、`SecretRecord`、`SecretScope`、`StoreSecretInput`、`UseSecretContext`、`SecretMetadataContext`、`SecretMetadata`、`SecretAuditEvent`、`secretScopeFromExecutionContext()` |
| `security/masking.ts` | 邮箱/手机/通用脱敏、递归字段策略、Secret redaction | `maskEmail()`、`maskPhone()`、`maskGeneric()`、`maskValue()`、`applyFieldPolicy()`、`redactSecrets()`、`MaskingType` |
| `security/index.ts` | 安全能力聚合服务与公共入口 | `SecurityService`、`SecurityOptions` + 上述安全导出 |

### cache / storage / scheduler / executor / events

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `cache/index.ts` | 命名空间缓存、TTL、LRU 近似淘汰、版本失效 | `CacheService`、`NamespacedCache`、`CacheEntry`、`CacheSetOptions` |
| `storage/index.ts` | 对象存储端口与本地实现；安全 key、原子写、Range、digest | `StorageService`、`StorageProvider`、`LocalStorageProvider`、`StorageObject`、`StorageReadResult`、`assertSafeObjectKey()` |
| `scheduler/index.ts` | cron/interval 任务、single-flight、超时、取消、Lease | `SchedulerService`、`MemorySchedulerLease`、`SchedulerLease`、`ScheduleDefinition`、`ScheduledJob` |
| `executor/index.ts` | 有界并发、取消、重试、进度；不是工作流引擎 | `Executor`、`ExecutorOptions`、`ExecutorResult` |
| `events/index.ts` | 进程内领域事件 Facade、Outbox 端口与内存实现 | `CordisEventBus`、`EventBus`、`OutboxStore`、`InMemoryOutbox` |
| `index.ts` | Core 根入口，re-export 所有公共模块 | 上述全部公共导出 |

## 主键 ID 规则

框架不再使用无业务含义的随机 UUID，也不在 `BaseEntity` 固化 `id` 字段。

每个具体实体自行定义**业务主键字段名**和**3 位前缀**，`BaseEntity` 不再固化 `id`：

```ts
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { createEntityId } from '@comlino/core/id'
import { FIELD_LENGTH, TenantEntity } from '@comlino/core/database'

@Entity({ tableName: 'crm_customer' })
export class CustomerEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  customerId: string = createEntityId(
    this.constructor as unknown as { idPrefix(): string; name?: string }
  )

  static override idPrefix(): string {
    return 'cus'
  }

  @Property({ type: 'string', length: 128 })
  name!: string
}
```

主键值格式：

```text
<3 位前缀>_<12 位 Base36 Snowflake>
usr_0k3m9q2xlpab
```

- 主键字段名由实体业务决定：`userId`、`tenantId`、`roleId`、`customerId` 等；
  `BaseEntity` 只提供 `createdAt/updatedAt`，不再声明 `id`。
- 每个具体实体必须覆写 `static idPrefix(): string`，返回自己的 3 位前缀。
- `BaseEntity.idPrefix()` 默认抛错；`createOrm()` 启动时检查每个具体实体是否覆写，
  缺失或前缀非法直接失败。
- Snowflake：62-bit，布局为 41-bit 毫秒时间戳 + 5-bit datacenterId +
  5-bit workerId + 11-bit sequence。
- 编码：固定 12 位小写 Base36；3 位前缀 + 1 位分隔符 + 12 位 = **16 位生成值**。
- 数据库列：主键/外键引用统一 `VARCHAR(32)`（2 的幂）。
- 时间有序：时间戳位于高位，固定宽度 Base36 的字典序与数值序一致；同一进程同一毫秒内
  sequence 递增，保证严格单调；时钟回拨默认复用最后时间戳（可配置为 throw）。
- 跨进程：datacenterId/workerId 必须唯一；62-bit Snowflake 是时间桶有序，不承诺
  跨节点严格生成顺序。
- 序列容量：每节点每毫秒 2048 个；溢出默认等待下一毫秒，可配置为 throw。
- 解析：`parseEntityId()` 返回 `{ prefix, body, timestamp, datacenterId, workerId, sequence }`；
  `entityIdTimestamp()` 可直接取绝对毫秒时间。
- 生产部署必须通过 `COMLINO_NODE_ID`（0-1023）或 `COMLINO_DATACENTER_ID` +
  `COMLINO_WORKER_ID` 配置唯一节点；未配置时使用随机 10-bit 节点，仅适合单机开发。

推荐前缀（具体值写在各自实体类中，不在中央常量表维护）：

| 前缀 | 实体/领域 | 前缀 | 实体/领域 |
|---|---|---|---|
| `usr` | User | `crd` | Credential |
| `ses` | Session | `rol` | Role |
| `rbd` | Role Binding | `grt` | Permission Grant |
| `res` | Resource | `nav` | Navigation |
| `dic` | Dictionary | `dit` | Dictionary Item |
| `set` | Setting | `tnt` | Tenant |
| `mbr` | Membership | `inv` | Invitation |
| `wsp` | Workspace | `prj` | Project |
| `opl` | Operation Log | `lgl` | Login Log |
| `ext` | Extension | `cus` | Customer（示例业务） |

```ts
import { SnowflakeIdGenerator, parseEntityId } from '@comlino/core/id'

const generator = new SnowflakeIdGenerator({ datacenterId: 1, workerId: 2 })
const id = generator.create('cus')
parseEntityId(id) // { prefix: 'cus', body: '...', timestamp, datacenterId, workerId, sequence }
```

> 说明：实体主键字段名是业务属性；对外 DTO 仍可以统一返回 `id` 字段，由 Service 映射。
> 通用 Repository 通过 `idField` 指定实体主键名，例如 `new TenantRepository(db, { idField: 'customerId', ... })`。

## 数据库

### 数据域规则与仓库

数据域只由实体继承关系决定，不会再由路由或 IAM 临时生成条件：

| 实体基类 | 数据域 | 自动过滤/填充字段 |
|---|---|---|
| `TenantEntity` | tenant | `tenantId` |
| `WorkspaceEntity` | workspace | `tenantId` + `workspaceId` |
| `ProjectEntity` | project | `tenantId` + `workspaceId` + `projectId` |
| 其他（`BaseEntity`/`AuditableEntity`/`ApplicationScopedEntity`/`OwnedEntity`） | global | 无数据域；`ApplicationScopedEntity` 有 `applicationId` 时自动过滤应用 |

请求级数据域访问使用 `DatabaseService.repository(entity, verifiedDataScope, options)`：
只接受 `ScopeAccessHandler` 签发的带 brand `VerifiedDataScope`；数据域比实体要求浅或
未验证都会拒绝，不会返回全表。全局表使用 `database.globalRepository(entity, options)`
并自行写显式过滤。`DataRepository` 每次查询/写入都强制数据域，作用域字段由仓库服务端
填充且禁止请求覆盖；尚未存在的能力不会硬塞字段，旧表可用 `scopeFields` 映射改列名但
不能改数据域级别（启动期校验，冲突/缺失字段直接失败）。

已有 `BaseRepository` / `TenantRepository` / `WorkspaceRepository` / `ProjectRepository`
仍可用于 `AuthorizationContext` 调用方，构造时会从实体继承推导 scope 字段（不是
`scopeFields` 手写级别）。系统/启动/全局服务使用 `database.boundaryRepository(entity, scope)`
的 `BoundaryRepository` 并显式声明边界；不要让请求 handler 用空作用域的
`boundaryRepository(entity, {})` 查租户数据。`db.em()`/`db.raw` 仅是兼容/内部表面（已
标记 deprecated），业务请求不得使用；Repository 实现内部可用 `withEntityManager`，但
必须保持数据域与行谓词强制。

跨租户后台任务/运营操作显式使用 `runAsSystem`：

```ts
await db.runAsSystem(
  { reason: '每日账单汇总', actor: systemPrincipal('billing-job') },
  async (system) => {
    const repo = system.repository(OrderEntity, { idField: 'orderId' })
    // 查询跨租户数据；每次打开系统访问都会写 SCOPE_SYSTEM_ACCESS 审计
  }
)
```

- `reason` 必须非空；
- `runAsSystem` 记录 `SCOPE_SYSTEM_ACCESS` 审计，`comlino check` 会禁止 HTTP endpoint 调用；
- 全局实体只能用 `globalRepository()`，scoped 实体只能用 `repository()`，不要互相混用。

### 字段长度规范

所有字符串列长度使用 **2 的幂**，统一定义在 `FIELD_LENGTH`：

| 常量 | 长度 | 典型用途 |
|---|---:|---|
| `FIELD_LENGTH.flag` | 8 | 状态、类型、locale |
| `FIELD_LENGTH.tiny` | 16 | 极短代码、IP |
| `FIELD_LENGTH.id` | 32 | 主键/外键引用 |
| `FIELD_LENGTH.short` | 32 | 短枚举/类型 |
| `FIELD_LENGTH.small` | 64 | 短名称/代码 |
| `FIELD_LENGTH.medium` | 128 | 标准名称、key、审计 id |
| `FIELD_LENGTH.large` | 256 | 长名称、resource key、URL |
| `FIELD_LENGTH.xlarge` | 512 | object key、hash、描述 |
| `FIELD_LENGTH.xxlarge` | 1024 | 预留的大文本值 |

规则：

- 主键/外键引用列使用 `FIELD_LENGTH.id = 32`；实际生成 ID 值为 16 位。
- 不再使用 36、80、190、191、254、255 等任意长度。
- `createOrm()` 会在 ORM 初始化后调用 `assertPowerOfTwoLengths()`；任何实体声明
  非 2 的幂的 `length` 都会导致启动失败。
- MySQL 使用 `utf8mb4` 时，2 的幂长度让唯一索引字节预算更容易预测（单列/组合索引
  仍需遵守 3072 bytes 限制）。
- SQLite 使用 TEXT affinity，不强制长度；逻辑元数据、MySQL/PostgreSQL DDL 仍遵循
  同一 2 的幂规范。
- 新增字段时优先复用 `FIELD_LENGTH`，不要写新的魔法数字。

## Core 服务与 Context key

应用启动后通过 Cordis Context 访问：

| key | 服务 | 来源 |
|---|---|---|
| `config` | `ConfigService` | 应用启动前提供 |
| `logging` | `LoggingService` | `core.logging` 组件 |
| `i18n` | `I18nService` | `core.i18n` 组件 |
| `security` | `SecurityService` | `core.security` 组件 |
| `database` | `DatabaseService` | `core.database`（配置了 database 时） |
| `cache` | `CacheService` | `core.cache` |
| `storage` | `StorageService` | `core.storage` |
| `scheduler` | `SchedulerService` | `core.scheduler` |
| `domainEvents` | `CordisEventBus` | `core.events` |
| `readiness` | `ReadinessService` | 应用启动时提供 |
| `contributions` | `ContributionSnapshot` | 应用启动前提供 |
| `comlino` | 应用标识/phase | 应用启动前提供 |

> 组件访问服务前必须声明 `inject`；这是 Cordis 的依赖解析和启动顺序保证。

## 使用

### 快速启动

```ts
import { bootstrapApplication } from '@comlino/core'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({ applicationId: 'my-app', listen: true })
const app = await bootstrapApplication({
  root: process.cwd(),
  target: 'portal',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { entities: preset.entities },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})
```

`bootstrapApplication` 会加载 `config/application.yaml` / `application.<profile>.yaml`，
创建 Cordis 应用、收集贡献、启动组件并建立 readiness。

### 手动装配组件

```ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, loadApplicationConfig } from '@comlino/core/config'

const config = await loadApplicationConfig({ root: process.cwd() })
const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'portal',
  target: 'portal',
  config: new ConfigService(config, process.cwd()),
  components: [
    {
      id: 'app.hello',
      provides: ['hello'],
      inject: ['config', 'logging'],
      apply(ctx) {
        const logging = ctx.get('logging')
        logging.get('app').info({}, 'hello component started')
        return () => logging.get('app').info({}, 'hello component stopped')
      }
    }
  ]
})
await app.start()
await app.stop()
```

组件遵守 Cordis 生命周期：`apply()` 可返回清理函数；异步初始化放在 `apply` 中，
应用会等待所有组件的异步 apply 完成后再进入 ready。`inject` 中声明的服务必须存在，
否则启动失败（fail closed）。

### 配置

```yaml
# config/application.dev.yaml
schemaVersion: '1.0'
application:
  id: my-app
  realm: portal
  profile: dev
  defaultLocale: zh-CN
  timezone: UTC
database:
  driver: sqlite
  connection: { filename: ${APP_DATA_DIR}/application.db }
  options: { journalMode: WAL, busyTimeoutMs: 5000 }
logging: { level: debug, format: json }
security:
  defaultPolicy: deny
  requireAccessDeclaration: true
  csrf: true
  cookie:
    secure: false
    httpOnly: true
    sameSite: lax
    # 可选：覆盖登录/CSRF/作用域 cookie 名称；省略项使用默认
    names:
      session: admin_session
      csrf: admin_csrf
      tenant: admin_tenant
      workspace: admin_workspace
      project: admin_project
  keyProvider: { type: environment, reference: COMLINO_MASTER_KEY }
  authKeyRef: PORTAL_AUTH_KEY
  masking: true
  # 可选：验证码策略；省略时 enabled=false、ttlSeconds=900、resendIntervalSeconds=60、maxAttempts=5
  otp:
    enabled: false            # 开启后注册（邮箱/手机号）与联系方式绑定必须校验验证码；密码重置始终需要验证码
    ttlSeconds: 900
    resendIntervalSeconds: 60
    maxAttempts: 5
    # 可选：默认规格（numeric-4 / numeric-6 / numeric-8 / alphanumeric-6 / alphanumeric-8 / token）
    # 普通验证码默认 numeric-6；邮件 password_reset 链接默认 token（可通过 codeFormats 显式覆盖）
    codeFormat: numeric-6
    codeFormats:
      register: numeric-6
      password_reset: token
```

`security.otp` 的字段均可省略且各有默认值；`enabled` 默认 `false`，保持既有注册/绑定行为。
验证码明文只在 `identity.otp.send` 领域事件载荷中出现，由外部扩展监听到事件后实现真实邮件/
短信发送；框架不内置 SMTP/短信通道。

`security.cookie.names` 的五个键均可省略，未配置时分别回退到
`comlino_session`、`comlino_csrf`、`comlino_tenant`、`comlino_workspace`、
`comlino_project`。名称必须匹配 `[A-Za-z0-9][A-Za-z0-9_.-]{0,63}` 且解析后互不重复；
同主机不同端口的多个服务应配置不同名称（浏览器 Cookie 不区分端口）。运行时通过公开
端点 `GET /api/runtime-config` 下发解析后的 `cookieNames`，浏览器端由
`@comlino/ui-modules` 的 `loadRuntimeCookieNames()` 读取。

`${ENV_VAR}` 缺失会直接失败；test/prod 禁止 SQLite；生产开启 HMR、Cookie 非 Secure、CORS
credentials + wildcard 都会拒绝启动。

## ComlinoApplication 是什么

`ComlinoApplication` 是单个应用进程的**装配根（composition root）**，不是 HTTP Server、不是业务框架，也不是第二个 DI 容器。

它负责：

```text
配置 + 贡献来源 + 组件定义 + Cordis Context
  -> 收集/冻结贡献
  -> 按 target 过滤组件
  -> 依赖拓扑排序
  -> 启动组件并等待异步 apply
  -> readiness / drain / 逆序 dispose
```

一个实例对应一个 `applicationId + realm + target`、一个 Cordis Context、一个组件图和一个数据库身份。Admin 与 Portal 是两个独立进程、两个 Application 实例，共享物理数据库但使用独立身份域、Auth Key 和 DB 账号。

### 能做什么

| API | 作用 |
|---|---|
| `start()` | 收集贡献、创建 Context、启动组件、进入 ready |
| `stop()` | readiness=false、执行 drain hook、逆序释放组件 |
| `diagnostics()` | 返回 phase、组件状态、贡献数量、readiness |
| `onDrain()` | 注册停止前回调 |
| `addReadinessCheck()` | 增加 readiness 检查 |
| `ctx` | 启动后的 Cordis Context |
| `snapshot` | 冻结后的贡献快照 |
| `phase` | 当前生命周期阶段 |

启动阶段：

```text
created -> collecting -> starting -> ready
                         │
                         └─ 失败 -> failed（逆序释放已启动组件）
stop: ready -> draining -> stopped
```

### 不负责什么

- HTTP 路由/鉴权/校验/Result：`@comlino/service`
- 业务领域：`@comlino/console` / Admin / Portal
- 生产 DDL 迁移：独立 `db migrate` 任务
- 扩展安装/plan/apply：`@comlino/extensions` / CLI
- 进程守护、集群编排、在线热加载、恶意插件沙箱

### 如何定义

组件必须实现 `ComlinoComponentDefinition`：

```ts
const component = {
  id: 'crm.customer',
  targets: ['portal'],
  provides: ['customers'],
  inject: ['database', 'logging', 'api'],
  apply(ctx) {
    const service = new CustomerService(ctx.get('database'))
    const dispose = ctx.provide('customers', service)
    return () => dispose()
  }
}
```

规则：

- `id` 唯一；`provides` 必须真实注册 service；
- `inject` 必须存在，未知依赖启动失败；
- `apply()` 可异步并返回 cleanup；
- 定时器/订阅通过 `ctx.effect()` 绑定；
- 业务路由用 `ctx.api.register()`，禁止直接注册 Fastify 路由；
- `httpComponent` 使用高 priority 或由 preset 放在最后。

### 如何整合

```ts
const preset = createPortalPreset({ applicationId: 'example-saas', listen: true })
const deployment = await loadDeployment({ root, target: 'portal', database: 'sqlite' })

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
await app.start()
```

扩展贡献在 collecting 阶段进入快照，扩展组件在 starting 阶段挂载；应用主入口不需要 import 扩展源码或手工添加路由/菜单/权限。

完整设计、生命周期、边界和整合方式见
[`docs/application-runtime.md`](../../docs/application-runtime.md)；
概念区别与整合实践见
[`docs/concepts-and-composition.md`](../../docs/concepts-and-composition.md)。

## 如何挂载

- 推荐通过 `ComlinoApplication` 或 `bootstrapApplication` 挂载；不要自建 DI/事件总线。
- `createCoreComponents()` 会按配置创建 logging/i18n/security/cache/storage/events/
  scheduler/database 组件；预设和示例都使用它。
- 业务组件放入 `components` 数组，声明 `provides`/`inject`/`priority`；HTTP 监听组件应使用高
  priority 或由预设放到最后。
- 如果应用没有数据库，配置中不要写 `database`，database 组件不会加载；没有 Web 的服务不会
  加载 UI/HTTP。

## 目录结构

```text
src/
  runtime/       应用、贡献、组件、readiness、bootstrap
  config/        YAML/环境变量/Schema 配置
  logging/       Pino + ALS + 脱敏
  i18n/          消息目录 + locale
  database/      ORM、实体、Repository、迁移、字段长度规范
  id/            3 位业务前缀 + 12 位 Base36 Snowflake 主键生成
  scope/         Scope 公共工具（复用 Base）
  security/      crypto、password、token、secret、masking
  cache/         内存缓存
  storage/       本地对象存储
  scheduler/     定时任务
  executor/      有界并发执行器
  events/        领域事件/Outbox
  index.ts       根导出
```

## 测试

```bash
pnpm vitest run packages/core/test
```

覆盖配置合并/环境变量/生产保护、日志脱敏、i18n 回退、加解密/AAD/密钥轮换、Argon2id、
Scope Repository、跨租户 404、乐观锁、软删除、事务回滚、迁移 checksum、调度与并发执行器。
