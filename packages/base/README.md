# @comlino/base

## 功能

纯 TypeScript 契约包，不依赖 Cordis、ORM、Node-only API、Fastify 或 React，可同时运行在
浏览器、Node 服务端和 SDK 中。它只定义类型、稳定协议和小型纯函数，不产生数据库、HTTP、
定时器或全局副作用。

## 模块用途清单

| 模块文件 | 用途 | 主要导出 |
|---|---|---|
| `status.ts` | 定义稳定业务状态码、HTTP 映射和消息 key；提供公共命名空间与启动期重复检测 | `StatusCode`、`StatusDefinition`、`defineCodes()`、`OK`、`CommonCodes`、`AuthCodes`、`ScopeCodes`、`ResourceCodes`、`BusinessCodes`、`ServiceCodes`、`SystemCodes`、`StatusRegistry`、`AnyStatusDefinition` |
| `exception.ts` | 统一框架异常；只保留少量语义子类，避免每个 code 一个异常类；未知异常安全归一化 | `ComlinoError`、`BusinessError`、`ValidationError`、`AuthenticationError`、`AuthorizationError`、`ScopeError`、`NotFoundError`、`ConflictError`、`InfrastructureError`、`RateLimitError`、`UpstreamTimeoutError`、`ErrorDetail`、`normalizeError()`、`isExpectedError()` |
| `response.ts` | 标准 JSON 响应包装与分页结果；区分成功/失败 envelope | `Result<T>`、`PageResult<T>`、`success()`、`failure()`、`pageResult()`、`isSuccess()`、`isFailure()` |
| `query.ts` | 分页参数、排序字段白名单、稳定 id tie-breaker、offset 计算和 ID 校验 | `PageQuery`、`PageQueryInput`、`PageQueryOptions`、`SortSpec`、`SortDirection`、`DEFAULT_PAGE_SIZE`、`MAX_PAGE_SIZE`、`normalizePageQuery()`、`pageToOffset()`、`parseId()` |
| `i18n.ts` | 国际化基础类型、locale 选择优先级、`Accept-Language` 解析、时区校验和消息插值 | `I18nMessage`、`I18nText`、`LocaleContext`、`LocaleResolution`、`validateTimezone()`、`resolveLocale()`、`parseAcceptLanguage()`、`interpolate()` |
| `identity.ts` | 身份域、Principal 类型与匿名/系统/服务身份构造；身份不等于角色 | `Realm`、`PrincipalKind`、`Principal`、`SubjectType`、`Subject`、`ANONYMOUS_PRINCIPAL`、`anonymousPrincipal()`、`systemPrincipal()`、`servicePrincipal()`、`isAuthenticated()` |
| `identity-events.ts` | 身份域领域事件契约：验证码发送事件与载荷（明文 `code` 只经事件交给外部监听器） | `IDENTITY_OTP_SEND_EVENT`、`IdentityOtpSendPayload`、`IdentityOtpRealm`、`IdentityOtpChannel`、`IdentityOtpPurpose` |
| `scope.ts` | 访问位置/数据范围模型；Scope 不是角色，也不是权限；包含 `none` 占位、`DataScope` 与只能由框架签发的 `VerifiedDataScope`；提供解析、稳定 key、父子包含和租户边界判断 | `Scope`、`ScopeType`、`SCOPE_TYPES`、`DataScope`、`DataScopeLevel`、`DataScopeRequirement`、`VerifiedDataScope`、`VERIFIED_DATA_SCOPE_BRAND`、`isVerifiedDataScope()`、`dataScopeFromScope()`、`scopeFromDataScope()`、`scopeKey()`、`tenantIdOf()`、`workspaceIdOf()`、`projectIdOf()`、`parseScope()`、`scopeContains()`、`scopeDepth()`、`sameTenant()`、`describeScope()` |
| `ownership.ts` | 资源归属类型与 SELF 数据范围基础判断 | `OwnerType`、`Ownership`、`SelfOwnershipPolicy`、`isOwner()`、`ownershipKey()` |
| `context.ts` | 请求/后台执行上下文与授权上下文契约；`RequestContext` 携带可选的 session `DataScope`；运行时 brand 防止普通对象伪造授权 | `RequestContext`、`ExecutionContext`、`FieldAccess`、`Predicate`、`AuthorizationContext`、`AUTHORIZATION_CONTEXT_BRAND`、`isAuthorizationContext()` |
| `predicate.ts` | 结构化行谓词 AST：校验、合并、内存求值、字段提取、字段策略交集；禁止任意 SQL | `PredicateValue`、`PredicateOptions`、`validatePredicate()`、`mergePredicates()`、`evaluatePredicate()`、`predicateFields()`、`intersectFieldPolicies()` |
| `events.ts` | 进程内领域事件、Outbox 条目、事件处理函数和审计事件契约 | `DomainEvent<T>`、`OutboxEntry`、`EventHandler<T>`、`EventSubscription`、`AuditEvent` |
| `types.ts` | 通用小型类型与树构建工具；树工具会拒绝重复节点和环 | `MaybePromise<T>`、`Nullable<T>`、`Mapper<Entity, Dto>`、`Codec<T>`、`IdRequest`、`TreeNode<T>`、`SelectOption<V>`、`buildTree()` |
| `index.ts` | 统一公共入口，按模块 re-export 全部契约 | 上述所有类型/函数/常量 |

## 使用

```ts
import {
  CommonCodes,
  BusinessError,
  defineCodes,
  normalizePageQuery,
  scopeContains,
  type Scope
} from '@comlino/base'

export const CustomerCodes = defineCodes('CRM', {
  NAME_EXISTS: { httpStatus: 409, messageKey: 'crm.customer.nameExists' }
})

throw new BusinessError(CustomerCodes.NAME_EXISTS, { name: 'Acme' })

const page = normalizePageQuery({ page: 1, pageSize: 20 }, {
  allowedSorts: ['id', 'createdAt', 'name']
})

const tenant: Scope = { type: 'tenant', tenantId: 't1' }
const workspace: Scope = { type: 'workspace', tenantId: 't1', workspaceId: 'w1' }
scopeContains(tenant, workspace) // true
```

### 状态码与异常

```ts
import { StatusRegistry, CommonCodes, ValidationError } from '@comlino/base'

const registry = new StatusRegistry()
registry.register(CommonCodes)
registry.freeze()

throw new ValidationError([
  { field: 'name', code: 'REQUIRED', message: 'name is required' }
])
```

### Scope 与 Predicate

Scope 包含 `{ type: 'none' }`（尚未选择数据域）、`system`、`platform`、`tenant`、
`workspace`、`project`；`none` 不包含任何数据域，`scopeContains()` 对 `none` 返回
`false`。`DataScope` 描述当前数据域层级和版本；`VerifiedDataScope` 带私有 brand，
只能由 `ScopeAccessHandler` 签发，业务代码不得自行构造或把普通对象当作已验证作用域。

```ts
import {
  parseScope,
  scopeContains,
  validatePredicate,
  evaluatePredicate,
  type Scope
} from '@comlino/base'

const scope = parseScope({ type: 'workspace', tenantId: 't1', workspaceId: 'w1' })
scopeContains(scope, { type: 'project', tenantId: 't1', workspaceId: 'w1', projectId: 'p1' }) // true
const none: Scope = { type: 'none' }
scopeContains(none, none) // false

const policy = validatePredicate({
  op: 'and',
  children: [
    { field: 'status', op: 'eq', values: ['ACTIVE'] },
    { field: 'tenantId', op: 'eq', values: ['t1'] }
  ]
})
evaluatePredicate(policy, { status: 'ACTIVE', tenantId: 't1' }) // true
```

## 如何挂载

`base` 是纯契约，**没有组件、没有 Cordis 插件、没有数据库/HTTP 副作用**。
它通过普通 ESM import 使用，不需要挂载；前端构建也不会引入 Node 原生依赖。

使用方式只有两种：

1. 业务代码直接 `import { ... } from '@comlino/base'`。
2. 其他 package 在自己的公共 API 中 re-export 需要的 base 契约。

## 测试

```bash
pnpm vitest run packages/base/test
```

覆盖状态码重复检测、异常安全载荷、分页/排序拒绝、Scope 包含关系、Predicate 复杂度限制、
i18n 回退、identity 事件契约和树环检测。

## 约束

- 不引入 Node-only API、ORM、Fastify、React 或 Cordis。
- 不放置需要连接数据库、读写文件或启动任务的实现。
- 新增公共状态码必须使用 `defineCodes()`，发布后 code 不随翻译变化。
- 未知敏感类型在字段策略中默认 fail closed。
- `VerifiedDataScope` 必须经 `ScopeAccessHandler` 签发；`isVerifiedDataScope()` 只做
  brand 检查，不是授权或行过滤本身。
