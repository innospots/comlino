# @comlino/service

## 功能

服务层统一入口，负责“协议/DTO 转换”，不承载领域规则：

- **声明式 API Registry**：所有业务路由必须先注册；重复 id、重复 method+path、
  非 `/api/` 业务路径、缺少 access、非法 resource/scope 都会失败。
- **Fastify HTTP 适配**：请求上下文、requestId/traceId、认证、session 数据域解析、
  `ScopeAccessHandler` 归属校验、资源授权、JSON Schema 校验、`Result` 包装、异常映射、
  访问日志、Audit Port、CORS、multipart、静态资源/SPA fallback。
- **认证/授权端口**：`AuthProvider`、`AuthorizationPort`、`ScopeAccessHandler`、`AccessGuard`；
  Service 不 import Console，由 Console IAM/Identity 实现端口。
- **校验**：Ajv 2020 + formats，错误映射为字段级 `details`。
- **OpenAPI 3.1**：从 RouteDefinition 生成，不依赖 Fastify 内部 schema。
- **流/文件**：SSE `SseChannel`、CSV 导入导出、Range/下载辅助。
- **Context**：Scope selector、session 数据域解析、request/trace id、locale/timezone 解析。

## 公共子路径

| 子路径 | 用途 |
|---|---|
| `@comlino/service` | 全部 Service 公共导出 |
| `@comlino/service/api` | RouteDefinition（含 `dataScope`）、ApiRegistry、AccessPolicy、RouteRequest |
| `@comlino/service/http` | Fastify HttpServer 与 HttpServerOptions |
| `@comlino/service/context` | requestId/traceId、Scope selector、DataScope 解析、RequestContext |
| `@comlino/service/security` | AuthProvider、AuthorizationPort、ScopeAccessHandler、AccessGuard、授权上下文签发 |
| `@comlino/service/validation` | Ajv JSON Schema 校验与字段错误 |
| `@comlino/service/exception` | ComlinoError 到安全 HTTP Result 的映射 |
| `@comlino/service/observability` | AuditPort、访问日志字段、审计目标解析 |
| `@comlino/service/openapi` | 从声明路由生成 OpenAPI 3.1 |
| `@comlino/service/stream` | SSE 事件格式化、SseChannel、Last-Event-ID |
| `@comlino/service/transfer` | CSV 导出/导入、公式注入防护、Content-Disposition |

## 源码模块与导出清单

### api

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `api/index.ts` | 声明式 API 注册表；访问策略/`dataScope`/路径/重复检查；启动前 freeze | `ApiRegistry`、`RouteDefinition`、`RouteRequest`、`AccessPolicy`、`DataScopeDeclaration`、`AuditDeclaration`、`RouteSchema`、`ResponseMode`、`HttpMethod`、`RouteMatch`、`normalizePath()`、`matchPath()`、`assertAccess()` |

### component

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `component.ts` | 提供 `ctx.api` / `ctx.http` 的 Cordis 组件 | `apiComponent()`、`ApiComponentOptions`、`httpComponent()`、`HttpComponentOptions` |

### context

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `context/index.ts` | requestId/traceId、Scope selector、DataScope 解析、locale/timezone 请求上下文 | `ScopeSelectorInput`、`CreateRequestContextInput`、`resolveRequestId()`、`resolveTraceId()`、`parseScopeSelector()`、`headerValue()`、`createRequestContext()` |

### security

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `security/index.ts` | 认证/授权端口；数据域归属校验与授权上下文签发；默认拒绝 | `AuthProvider`、`AuthenticatedIdentity`、`AuthenticationRequest`、`AnonymousAuthProvider`、`AuthorizationPort`、`AuthorizationRequest`、`DefaultDenyAuthorizationPort`、`ScopeAccessHandler`、`ScopeOwnershipPort`、`ScopeVerifyInput`、`ScopeDeniedEvent`、`AuthorizationContextInput`、`issueAuthorizationContext()`、`AccessGuard`、`ANONYMOUS_PRINCIPAL`、`isAuthenticated()` |

### validation

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `validation/index.ts` | Ajv 2020 JSON Schema 校验；字段级错误；校验不等于授权 | `ValidationResult`、`validateSchema()`、`assertSchema()`、`compileSchema()` |

### exception

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `exception/index.ts` | 已知异常安全映射；未知异常不泄漏内部信息 | `HttpErrorResult`、`toHttpError()`、`validationFailure()`、`notFound()`、`internalError()`、`isComlinoError()` |

### observability

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `observability/index.ts` | HTTP 审计端口、访问日志字段、审计目标解析 | `AuditRecordInput`、`AuditPort`、`NoopAuditPort`、`resolveAuditTarget()`、`AccessLogInput`、`accessLogEntry()` |

### openapi

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `openapi/index.ts` | 从 RouteDefinition 生成 OpenAPI 3.1 和简单文档页 | `OpenApiOptions`、`buildOpenApi()`、`renderDocsHtml()` |

### stream

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `stream/index.ts` | SSE 事件格式、异步通道、重放窗口 | `SseEvent`、`formatSseEvent()`、`SseChannel`、`acceptLastEventId()` |

### transfer

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `transfer/index.ts` | CSV 序列化/流式导出/解析、公式注入防护、附件文件名编码 | `CsvColumn`、`escapeCsv()`、`toCsv()`、`createCsvStream()`、`parseCsv()`、`csvToRecords()`、`contentDisposition()` |

### http

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `http/index.ts` | Fastify 适配器：CORS、认证、Scope、授权、校验、Result、异常、审计、静态/SPA、SSE | `HttpServer`、`HttpServerOptions` |

### 根入口

| 文件 | 用途 | 主要导出 |
|---|---|---|
| `index.ts` | Service 公共入口 | 上述全部公共导出 |

## 职责边界

- Service 只做协议/DTO 转换，不承载领域规则；业务规则在领域 Service，数据范围在 Repository。
- 业务代码只能使用 `ctx.api.register()`，不能直接调用 Fastify 注册路由。
- Service 不 import Console；`AuthProvider`/`AuthorizationPort` 由 Identity/IAM 实现。
- JSON API 默认使用 `Result` 包装；Pactor sitemap/pages、文件、SSE、第三方协议使用原生响应。
- 字段策略和脱敏在响应边界执行，但不替代 API/Repository 授权。
- 未知异常统一映射为 `SYSTEM.INTERNAL_ERROR`，不返回 SQL/配置/Secret。

## 使用

### 注册一条路由

```ts
import type { RouteRequest } from '@comlino/service'

ctx.get('api').register({
  id: 'crm.customer.list',
  method: 'GET',
  path: '/api/crm/customers',
  summary: '客户列表',
  tags: ['crm'],
  access: { type: 'resource', resource: 'crm.customer:list', scope: 'tenant' },
  dataScope: { require: 'tenant' }, // 数据域归属在资源授权前校验
  schema: {
    querystring: {
      type: 'object',
      properties: { page: { type: 'string', pattern: '^[1-9][0-9]*$' } }
    }
  },
  audit: {
    action: 'LIST',
    resource: 'crm.customer',
    targetId: 'query.tenantId',
    captureFields: ['query.tenantId'],
    recordFailure: true
  },
  handler: async (request: RouteRequest) => {
    // authorization 已由 AccessGuard 签发；业务规则在领域 Service 中
    return ctx.get('customers').page(request.authorization!, request.query as PageQuery)
  }
})
```

### HTTP 响应模式

- `result`（默认）：`{ success: true, code: 'OK', data, requestId }`；HTTP status 可配
  `successStatus: 201`。
- `native`：直接返回原生响应，用于 Pactor sitemap/pages、health、docs；可返回 `{ statusCode, headers, body }`。
- `stream`：handler 返回 `{ body, contentType, fileName }`，用于文件/二进制/长文本。
- `sse`：handler 返回 `SseChannel` 或 AsyncIterable；适配器负责心跳、断开和安全响应头。重放需要 handler 用 `acceptLastEventId()` 校验游标并自行保存事件。

异常由统一异常处理器转换为安全 `Result`；未知错误只返回 `SYSTEM.INTERNAL_ERROR`，
不会泄漏 SQL/配置/Secret。

## 如何挂载

在 `ComlinoApplication` 中按以下顺序挂载：

```ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent } from '@comlino/service'
import { createConsoleComponents } from '@comlino/console'

const app = new ComlinoApplication({
  applicationId: 'my-app',
  realm: 'portal',
  target: 'portal',
  config,
  sources: [consoleSource],
  components: [
    ...createConsoleComponents({ applicationId: 'my-app', realm: 'portal' }),
    apiComponent(),                        // 提供 ctx.api
    httpComponent({
      listen: true,
      after: ['identity', 'iam', 'tenants', 'resources', 'navigation', 'audit'],
      static: { root: 'public', spa: true },
      csp: "default-src 'none'",
      docs: { enabled: true }
    })                                     // 提供 ctx.http，最后启动
  ],
  core: {
    database: { entities: consoleEntities('portal') },
    security: { keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' } }
  }
})
```

要点：

- `apiComponent()` 只提供空 Registry；业务组件在自己的 `apply` 中注册路由。
- `httpComponent()` 设置 `priority: 1000`，保证所有业务组件完成路由注册后再 freeze/listen。
- `authService`/`authorizationService` 默认解析 `identity`/`iam`；也可显式传
  `authProvider` / `authorizationPort`。`httpComponent` 找不到 authorization port 会启动失败；
  直接 `new HttpServer()` 时缺省为匿名认证 + 默认拒绝。
- `audit` 是可选项；不传时 Service 使用 `NoopAuditPort`。也可传 `auditService: 'audit'`，
  Service 会调用该服务的 `asAuditPort()`；Admin/Portal preset 默认使用这种方式。
  需要完全自定义时仍可显式传 `audit: auditService.asAuditPort()`。
- `after` 中列出必须在监听前就绪的服务；否则 HTTP 可能在扩展路由注册前 freeze。
- 不要在业务代码直接 `fastify.route()`；`onRoute` 会拒绝未声明路由。
- `/health/live`、`/health/ready`、`/docs` 通过 system route 显式登记。

## 鉴权顺序

```text
requestId/ALS -> CORS -> CSRF（Cookie + 非安全方法） -> 认证（Principal + session dataScope）
  -> 数据域解析/ScopeAccessHandler 归属校验 -> 资源授权 -> Schema 校验 -> handler
  -> 字段策略/DTO -> Result -> Audit/Access Log
```

`public` 允许匿名；`authenticated` 要求有效 Principal；`resource` 需要
AuthorizationPort 返回匹配 resource 且 scope 不宽于请求 scope 的 brand context；
`service/internal` 要求 service/system principal。声明非 `none` `dataScope` 的路由在
资源授权前调用 `ScopeAccessHandler.verify()` 校验 membership/父级链并签发
`VerifiedDataScope`；未配置 handler、匿名访问（401）、非成员/不属于当前链路（404）或
停用目标（403）都会在 handler 前失败。认证/授权失败不会执行 handler。

## 调用链路

### 正常请求

```mermaid
sequenceDiagram
  participant C as Client
  participant F as Fastify
  participant H as HttpServer
  participant A as AuthProvider
  participant G as AccessGuard
  participant P as AuthorizationPort
  participant V as Validation
  participant D as Domain Service
  participant R as Repository
  participant L as Audit/Logger

  C->>F: HTTP request
  F->>H: onRequest (requestId/traceId)
  H->>A: authenticateIdentity(headers, realm)
  A-->>H: Principal + optional session dataScope
  H->>H: resolve dataScope (session authoritative; ignore URL query)
  opt dataScope route
    H->>H: ScopeAccessHandler.verify()
  end
  H->>G: guard(route, context)
  G->>P: authorize(resource, requiredScope)
  P-->>G: AuthorizationContext
  G-->>H: authorization / deny
  H->>V: params/query/body/headers schema
  V-->>H: validated data or 400
  H->>D: handler(context, authorization, data)
  D->>R: DataRepository query/write (entity-derived scope)
  R-->>D: entity/DTO
  D-->>H: result
  H->>H: field policy + Result envelope
  H->>L: audit outcome + access log
  H-->>C: HTTP status + Result
```

### 认证与权限

```mermaid
sequenceDiagram
  participant H as HttpServer
  participant G as AccessGuard
  participant I as IAM
  participant DB as Resource/Binding/Grant/Policy
  participant C as AuthorizationContext

  H->>G: guard(route.access, RequestContext)
  alt public
    G-->>H: no authorization required
  else authenticated
    G->>G: require Principal, no resource grant
    G-->>H: no AuthorizationContext
  else resource
    G->>I: authorize(resource, requiredScope)
    I->>DB: resource active (app/realm/code)
    I->>DB: membership + active bindings
    I->>DB: ALLOW/DENY grants
    I->>DB: data/field policy
    I-->>G: branded AuthorizationContext
    G->>G: resource equality + scope containment
    G-->>H: authorization
  else service/internal
    G->>G: require service/system principal
    G->>I: authorize(resource, system scope)
  end
```

### CORS 预检

```mermaid
sequenceDiagram
  participant B as Browser
  participant F as Fastify + @fastify/cors
  participant H as HttpServer

  B->>F: OPTIONS /api/... (Origin, Access-Control-Request-*)
  F->>F: exact origin allowlist + methods/headers
  F-->>B: 204 + Access-Control-Allow-*
  Note over B,H: 预检不执行认证、授权或 handler
```

### 路由注册与启动

```mermaid
sequenceDiagram
  participant A as apiComponent
  participant D as Domain Components
  participant W as webComponent
  participant H as httpComponent
  participant R as ApiRegistry
  participant F as Fastify

  A->>R: create empty registry
  D->>R: register routes (ctx.api.register)
  W->>R: register runtime routes
  H->>R: prepare()
  H->>R: register system routes (health/docs)
  H->>R: freeze()
  H->>F: mount declared routes
  H->>F: ready()
  H->>H: assert all mounted routes declared
  H->>F: listen()
```

### 跨模块职责边界

调用链不是 Service 独占。Service 负责 HTTP 协议骨架和强制顺序，认证、授权、资源目录、数据范围、审计落库和业务处理分别由其他模块提供。

| 调用链阶段 | Service | 其他模块 |
|---|---|---|
| HTTP / hooks / CORS / CSRF | Fastify 适配、hooks、访问策略、结果包装 | `core` 提供配置、i18n、日志、readiness |
| requestId / traceId / ALS | 生成、校验、写入请求状态 | `core/logging` 提供 `withLogContext()` |
| 认证 | 调用 `AuthProvider`，保证认证在授权前 | `console/identity` 实现 Session 和 Cookie |
| 选择器/上下文解析 | 解析 session 数据域、镜像 cookie/header（忽略 query），构造 `RequestContext` | `console/identity` 提供 session 数据域与 legacy 兜底写回 |
| 数据域归属校验 | 调用 `ScopeAccessHandler` 校验租户/成员/父子链并签发 `VerifiedDataScope` | `console/identity` 提供租户/成员/空间/项目查询端口 |
| 授权 | 调用 `AuthorizationPort`，校验 resource/scope | `console/iam` 查询 RoleBinding、Grant 和字段策略 |
| 资源目录 | 声明 `access.resource` | 启动时冻结的 ContributionSnapshot 资源集合 |
| Schema 校验 | Ajv 校验 params/query/body/headers | 各域模块提供 JSON Schema |
| handler | 只在认证、授权、校验通过后调用 | `console` / `admin` / `portal` / 扩展实现业务 |
| 数据范围 | handler 使用 `DataRepository` 与 `VerifiedDataScope` | `core` 按实体继承强制过滤/填充归属；global 表走 `globalRepository` |
| 字段脱敏 | 响应边界执行 field policy | Repository/DTO 也必须遵守字段策略 |
| 审计 | 调用 `AuditPort`、写访问日志 | `console/audit` 落库；`core/logging` 写技术日志 |
| OpenAPI / 静态 / SSE | 生成文档、静态资源、SSE 适配 | `web` 提供 Pactor 资源和页面 |

实际链路：

```text
HTTP
  -> [service] HttpServer / hooks
  -> [service] AuthProvider 调用（可选 authenticateIdentity）
  -> [console/identity] Session / Cookie + session dataScope
  -> [service] RequestContext + dataScope 解析；非 none dataScope 走 ScopeAccessHandler
  -> [service] AccessGuard
  -> [console/iam] AuthorizationPort（资源 + RoleBinding + Grant + FieldPolicy）
  -> [service] Schema 校验
  -> [console/admin/portal/extension] handler
  -> [core] DataRepository / Database（实体继承决定数据域过滤）
  -> [service] 字段策略 / Result / AuditPort / Access Log
  -> [console/audit] 审计落库
```

必须由其他模块提供的能力：

- **认证**：`console/identity` 的 `authProvider`（`authenticateIdentity()` 返回 session dataScope）；没有它时 `public` 仍可匿名，但 `authenticated`/`resource` 会 401。
- **授权**：`console/iam` 的 `IamService`；`httpComponent` 找不到 authorization port 会启动失败，直接 `new HttpServer()` 则默认拒绝。
- **资源目录**：启动时冻结的 ContributionSnapshot 资源集合；路由声明了未贡献资源时，授权阶段拒绝。
- **数据范围**：`core` 的 `DataRepository`/实体继承；`ScopeAccessHandler` 校验归属后 handler 用 `VerifiedDataScope` 访问数据。handler 绕过 Repository 直接查库或使用空作用域仓库，数据域不会自动生效。
- **审计**：`console/audit` 的 `asAuditPort()`；`audit`/`auditService` 未配置时 Service 使用 `NoopAuditPort`。
- **业务处理**：各领域 Service 和扩展 handler；Service 不承载领域规则。
- **页面协议**：`web` 的 Pactor sitemap/pages 适配。

装配检查：

1. 同时挂载 `apiComponent()` 和 `httpComponent()`。
2. `httpComponent.after` 包含 `identity`、`iam`、`resources` 等依赖。
3. 独立应用显式传 `authProvider` / `authorizationPort`；`httpComponent` 默认从 `identity` 解析 `authProvider` 与 `scopeAccessHandler`；需要 HTTP 路由审计时传 `audit` 或 `auditService`。
4. 扩展/领域贡献必须注册 route、resource 和 handler；资源在贡献冻结阶段进入快照；scoped 路由声明 `dataScope`。
5. handler 使用 `DataRepository`（传入已验证的 `VerifiedDataScope`）或兼容的 `AuthorizationContext` Repository；系统/启动/全局服务使用显式边界仓库，不直接使用裸 EntityManager / `db.em()` / `db.raw`。

边界规则：

- Service 不 import Console；依赖方向是 Console 实现 Service 端口。
- 业务代码只使用 `ctx.api.register()`，不能直接调用 Fastify 注册绕过 `onRoute`。
- 客户端 scope selector 永远不可信；浏览器数据域以 session 为准，cookie 仅镜像，URL query 被忽略。
- Schema 校验不等于授权；字段脱敏也不等于 Repository 行级过滤。
- 领域模块可以增加业务限制，但不能覆盖认证、数据域归属校验、授权的强制顺序。

## 报文约定

### 请求

```http
GET /api/crm/customers?page=1&pageSize=20 HTTP/1.1
Host: api.example.com
Authorization: Bearer <session-token>
x-comlino-scope: tenant:t1
x-comlino-locale: zh-CN
x-comlino-timezone: Asia/Shanghai
x-request-id: 8f4c2d1e
Accept: application/json
```

JSON 请求使用 `Content-Type: application/json`：

```http
POST /api/crm/customers HTTP/1.1
Content-Type: application/json
Authorization: Bearer <session-token>
x-comlino-scope: tenant:t1

{"name":"Acme","level":"A"}
```

常用请求头：

| Header | 用途 |
|---|---|
| `Authorization: Bearer ...` | 会话令牌；Console Identity 也接受 Cookie `comlino_session` |
| `Cookie: comlino_tenant=...` | 浏览器选择镜像（显示/兼容）；服务端以 session 数据域为准，`POST /api/auth/scope` 同时更新两者 |
| `x-comlino-scope` | 紧凑或 JSON scope selector，仅用于程序化调用；`security.scopeHeaders: 'service-only'` 时仅 service/system 生效 |
| `x-comlino-tenant` / `x-comlino-workspace` / `x-comlino-project` | 分字段 scope selector，仅程序化调用（无 session）；`service-only` 时仅 service/system 生效 |
| `x-comlino-locale` / `Accept-Language` | 错误消息本地化 |
| `x-comlino-timezone` | 请求时区；未提供时使用 I18n/application 时区 |
| `x-request-id` | 客户端关联 id；只有符合严格格式才复用，否则重新生成 |
| `x-request-trace-id` / `traceparent` | trace 关联；不作为安全凭据 |

### 成功

```json
{
  "success": true,
  "code": "OK",
  "data": { "id": "cus_000000000001" },
  "requestId": "8f4c..."
}
```

HTTP status 默认 200；创建类路由可设置 `successStatus: 201`。无响应体使用 204。

### 失败

```json
{
  "success": false,
  "code": "AUTH.FORBIDDEN",
  "message": "Forbidden",
  "requestId": "8f4c..."
}
```

### 校验失败

```json
{
  "success": false,
  "code": "COMMON.VALIDATION_FAILED",
  "message": "Validation failed",
  "requestId": "8f4c...",
  "details": [
    { "field": "body.name", "code": "minLength", "message": "must NOT have fewer than 2 characters" }
  ]
}
```

### 常见错误状态

| HTTP | code | 场景 |
|---|---|---|
| 400 | `COMMON.VALIDATION_FAILED` | body/query/params/headers schema 不匹配 |
| 401 | `AUTH.UNAUTHENTICATED` | `authenticated`/`resource` 路由缺少有效 Principal |
| 403 | `AUTH.FORBIDDEN` | 无资源授权、显式 DENY、CSRF 校验失败 |
| 403 | `SCOPE.ACCESS_DENIED` | scope 不足或授权上下文越界 |
| 404 | `RESOURCE.NOT_FOUND` | 路由或目标资源不存在 |
| 409 | `RESOURCE.CONFLICT` | 唯一键/版本/状态冲突 |
| 500 | `SYSTEM.INTERNAL_ERROR` | 未预期异常，响应不包含内部细节 |

### SSE

```text
id: 1
event: tick
data: {"n":1}

```

`SseChannel` 自动生成时间戳+随机 id；心跳为 `: ping`；客户端断开通过 AbortSignal 取消。

## 认证（Authentication）

`AuthProvider` 负责把传输层凭据转为 `Principal`，并可返回 session 数据域：

```ts
interface AuthProvider {
  authenticate(request: AuthenticationRequest): Promise<Principal | undefined>
  authenticateIdentity?(request: AuthenticationRequest): Promise<AuthenticatedIdentity | undefined>
  commitScope?(sessionId: string, scope: VerifiedDataScope): Promise<{ version: number } | void>
  revalidate?(principal: Principal): Promise<boolean>
}
```

`AuthenticatedIdentity` 携带 `principal` 与可选 `session: { id, dataScope }`；`commitScope()`
用于旧 session（`scope_version < 0`）首次 cookie 兜底校验通过后写回服务端数据域。

Console Identity 默认支持（实现：`packages/console/src/identity/service/identity.service.ts`）：

- `Authorization: Bearer <session-token>`
- Cookie `<security.cookie.names.session>`（默认 `comlino_session`）`=<token>`

认证优先级：`Authorization: Bearer` 先于 Cookie；无效 Bearer 不会回退到 Cookie。

Cookie 名称由 `security.cookie.names` 的 `session`/`csrf`/`tenant`/`workspace`/`project`
控制，未配置项使用 `comlino_*` 默认名称；名称格式不合法或解析后重复会让配置加载失败。
`GET /api/runtime-config`（public、native）返回 `{ cookieNames }`，供浏览器端
`@comlino/ui-modules` 的 `loadRuntimeCookieNames()` 在首次渲染前同步自定义名称。

认证结果：

- 无凭据 → `undefined` → 匿名；
- 无效/过期/撤销凭据 → `undefined`；
- 有效 → `Principal { id, kind:'user', realm }`。

HTTP 行为：

- `public`：允许匿名；如果带有效凭据，仍解析身份；无效凭据按匿名处理（AuthProvider 返回 `undefined`，或抛出 `AuthenticationError` 时被忽略），不返回 401；
- `authenticated`：必须有有效 Principal，否则 401；
- `resource`：先认证，再校验声明的 `dataScope` 归属，再资源授权；
- `service/internal`：要求 service/system Principal。

认证失败不会执行 handler、schema 校验或业务 Repository 操作（AuthProvider 自身可能查询会话）。

## 权限（Authorization）

### 资源编码

资源编码格式固定：

```text
<extension>.<entity>:<action>
crm.customer:list
crm.customer:update
crm.customer:download
```

路由的 `access.resource` 必须与 `ResourceDefinition.code` 完全匹配；当前不支持通配符或前缀匹配。
授权端口由 `packages/console/src/iam/service/iam.service.ts` 的 `IamService` 实现。
资源集合由启动时冻结的 ContributionSnapshot 提供；路由声明的资源不在集合中时，IAM 授权拒绝。当前不维护 `cm_resource` 目录表。

### 匹配过程

1. `AccessGuard` 检查 route access；
2. `dataScope` 非 `none` 的路由先由 `ScopeAccessHandler` 校验租户/成员/父级链并签发 `VerifiedDataScope`；
3. `AuthorizationPort.authorize({ context, resource, requiredScope })`；
4. IAM 使用启动时冻结的资源集合校验 `(realm, resourceCode)`；
5. 校验请求 scope（tenant/workspace/project）与 membership/父关系；IAM 不再生成数据域行谓词；
6. 找 principal 的有效 RoleBinding（subject/scope/有效期/状态）；
7. 找 role 的 ALLOW grant；显式 DENY 优先；
8. 加载 FieldPolicy；
9. 签发带 brand 的 `AuthorizationContext`（resource、scope、fields、policyVersion）；
10. `AccessGuard` 再次校验返回的 resource 相同、scope 不宽于请求 scope；
11. 业务 handler 使用 `DataRepository` 按实体继承和 `VerifiedDataScope` 强制数据域过滤。

默认拒绝：没有 active resource、没有 grant、binding 过期/撤销、membership 无效、scope 不匹配都返回 403（路由不存在才是 404）。

## Scope selector 与数据域

Scope 表示请求当前所处的位置（`none`/`system`/`platform`/`tenant`/`workspace`/`project`），
不是权限本身。`DataScope` 是业务数据域（`none`/`tenant`/`workspace`/`project` + `version`），
`VerifiedDataScope` 只能由 `ScopeAccessHandler` 签发。

浏览器里数据域的权威来源是**服务端 session 表**（`ptl_session` / `adm_session` 的
`tenant_id`、`workspace_id`、`project_id`、`scope_version`）。Cookie 只是显示镜像：

```http
Cookie: comlino_tenant=t1; comlino_workspace=w1; comlino_project=p1
```

（以上为默认名称；配置了 `security.cookie.names` 时使用对应 `tenant`/`workspace`/`project`
名称，认证 cookie 与 CSRF cookie 名称同理。）

修改选择通过唯一写入接口 `POST /api/auth/scope`：

```http
POST /api/auth/scope
Content-Type: application/json
x-comlino-csrf: <comlino_csrf>

{"tenantId":"t1","workspaceId":"w1","projectId":"p1"}
```

- 需要登录（`authenticated`）；先经 `ScopeAccessHandler` 校验 membership → workspace
  属于该 tenant → project 属于该 workspace，失败返回 404 且不修改 session/cookie；
- 成功后先持久化 session 字段并递增 `scope_version`，再返回新的镜像 `Set-Cookie`；
- 响应体返回 `scope`、`dataScope`、`scopeVersion`；普通响应带 `x-comlino-scope-version`；
- 请求体缺省的层级会被清除，从 project 切回 tenant 不会留下旧 workspace；
- cookie 属性沿用 `security.cookie`（`Secure`、`SameSite`），名称沿用
  `security.cookie.names`（未配置项回退默认），与会话 cookie 同级；
- 旧 session（`scope_version < 0`）首次访问带 `dataScope` 路由时可按 cookie 兜底校验，
  通过后写回 session。

解析规则：

- 浏览器 cookie session：session 的 `dataScope` 为权威；cookie 与 session 不一致时按
  session 解析、记录 `SCOPE_STALE` 并回写 cookie。
- 无 session（Bearer token）或旧 session 兜底：`x-comlino-scope` → 分字段 header → cookie；
  URL 查询参数中的 `tenantId`/`workspaceId`/`projectId` 永远忽略。
- 浏览器默认不允许用户用 scope header 改数据域：`security.scopeHeaders` 默认 `any`
  保持兼容，推荐生产配置为 `service-only`，这时只有 service/system 身份可发送
  `x-comlino-*` 作用域 header；`httpComponent({ scopeHeaders })` 可覆盖。
- malformed compact/JSON header 直接返回 `SCOPE.INVALID_SCOPE`（HTTP 400）；malformed
  cookie 被当作未提供（跳过），不会阻断页面/登出路径。
- 没有数据域选择时：Portal realm 解析为 `none`（fail closed）；非 Portal realm 默认
  `system`；业务代码不得把默认值当成租户授权。
- 路由通过 `dataScope` 声明最小数据域：
  `{ require: 'tenant' | 'workspace' | 'project', workspaceMembership?: boolean,
  projectMembership?: boolean }`，刻意全局的路由声明 `{ require: 'none', reason }`；
  公开路由不能声明非 none 数据域，非 GET/HEAD 的 scoped 路由必须使用 `resource` access。
- 资源声明的 `scope` 决定所需权限范围；授权上下文中的 scope 不得比请求选择更宽；
- 同时写多个 cookie 时必须发出多个 `set-cookie` 头，不能用逗号拼成一个（RFC 6265
  不允许，浏览器只会保留一个）。

## 哪些接口忽略 Auth / Permission

没有 `skipAuth` 或 `skipPermission` 开关；**访问策略本身就是开关**：

| access.type | 需要认证 | 需要资源权限 | 典型用途 |
|---|---|---|---|
| `public` | 否 | 否 | 登录、注册、健康检查、公开页面 |
| `authenticated` | 是 | 否 | `/auth/me`、个人偏好、无资源的登录态接口 |
| `resource` | 是 | 是 | 业务 CRUD、文件、租户管理 |
| `service` | 是（service/system） | 是 | 服务间调用 |
| `internal` | 是（service/system） | 是 | 内部/运维接口，另需网络策略 |

示例：

```ts
// 忽略认证 + 权限
access: { type: 'public' }

// 只要求登录，不要求具体资源
access: { type: 'authenticated' }

// 要求登录 + 资源权限
access: { type: 'resource', resource: 'crm.customer:list', scope: 'tenant' }

// 服务身份 + 资源权限
access: { type: 'service', resource: 'internal.customer:sync' }
```

判断位置：

`HttpServer.handle()` 的处理顺序：

```text
HttpServer.handle()
  -> guard.authenticateIdentity()（Principal + 可选 session dataScope）
  -> 解析 session 数据域/镜像 cookie/header（URL query 忽略）
  -> dataScope 路由：ScopeAccessHandler.verify() 签发 VerifiedDataScope
  -> AccessGuard / IAM 资源授权
  -> schema validation
  -> handler
```

`public` 允许匿名；`authenticated` 要求有效 Principal；`resource` 要求有效资源授权；
`service/internal` 要求 service/system principal。`dataScope` 非 `none` 的路由必须配置
`ScopeAccessHandler`（`httpComponent` 默认从 `identity` 解析）；未配置、匿名访问、归属
校验失败或非 resource 的写路由声明数据域都会在 handler 前失败或注册期拒绝。

未声明 access 的路由在 `ApiRegistry.register()` 阶段就失败；未声明的 Fastify 业务路由在 `onRoute` 阶段失败（自动 OPTIONS/HEAD 与框架 static wildcard 除外）。

## CORS

默认 same-origin；只有配置开启时才注册 `@fastify/cors`：

```yaml
server:
  cors:
    enabled: true
    origins: ['https://admin.example.com', 'https://portal.example.com']
    methods: [GET, POST, PATCH, DELETE, OPTIONS]
    allowedHeaders:
      [
        authorization,
        content-type,
        x-comlino-scope,
        x-comlino-tenant,
        x-comlino-workspace,
        x-comlino-project,
        x-comlino-locale,
        x-comlino-timezone,
        x-request-id,
        x-request-trace-id
      ]
    exposedHeaders: [x-request-id]
    credentials: true
    maxAge: 600
```

规则：

- origin 必须精确匹配 allowlist，不支持任意反射；自定义请求头必须加入 `allowedHeaders`，否则预检失败；
- `credentials=true` 禁止 `*`；`credentials=false` 时 `origins: ["*"]` 允许所有 origin；
- OPTIONS 预检不执行认证/授权/handler；
- CORS 只约束浏览器，不替代 server-to-server 鉴权或 CSRF；
- WebSocket 需要单独 Origin 校验。

预检成功响应示例：

```http
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://portal.example.com
Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS
Access-Control-Allow-Headers: authorization, content-type, x-comlino-tenant
Access-Control-Allow-Credentials: true
Access-Control-Max-Age: 600
Vary: Origin
```

## CSRF 与安全响应头

`HttpServerOptions.csrf` 是可选的 Cookie CSRF 校验器：

```ts
httpComponent({
  csrf: {
    async verify(request) {
      // 校验 double-submit token、Origin 或 SameSite 策略
      return true
    }
  }
})
```

行为：

- 只对 `POST/PUT/PATCH/DELETE` 且带 `Cookie` 的请求执行；
- 返回 `false` 时直接 403，不进入认证、授权、schema 或 handler；
- Bearer-only 请求没有 Cookie 时跳过该校验器；
- 推荐同时校验 `Origin`/`Referer`，不要只依赖 CORS；
- 普通响应和 SSE hijack 都写入 `x-request-id`、`x-content-type-options: nosniff`、`x-frame-options: DENY`、`referrer-policy: no-referrer`。

## CSP 与安全响应头

`httpComponent` / `HttpServer` 可显式设置 CSP：

```ts
httpComponent({
  csp: "default-src 'none'; frame-ancestors 'none'"
})
```

适配器对所有普通响应写 `x-content-type-options: nosniff`、
`x-frame-options: DENY`、`referrer-policy: no-referrer` 和 `x-request-id`；
设置 `csp` 后额外写 `content-security-policy`，SSE hijack 响应也会写入。CSP 内容由应用决定，
Service 不擅自放宽或替换。

## Schema 如何定义

`RouteSchema` 使用 JSON Schema（Draft 2020-12）：

```ts
schema: {
  params: {
    type: 'object',
    required: ['id'],
    properties: { id: { type: 'string', minLength: 1 } },
    additionalProperties: false
  },
  querystring: {
    type: 'object',
    properties: {
      page: { type: 'string', pattern: '^[1-9][0-9]*$' },
      pageSize: { type: 'string', pattern: '^[1-9][0-9]*$' }
    },
    additionalProperties: false
  },
  body: {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string', minLength: 1 } },
    additionalProperties: false
  },
  headers: {
    type: 'object',
    properties: { 'x-comlino-tenant': { type: 'string' } }
  },
  response: { /* 用于 OpenAPI 文档 */ }
}
```

运行时校验：

- `params`、`querystring`、`body`、`headers` 在 handler 前校验；
- Ajv 配置：`coerceTypes:false`、`removeAdditional:false`、`useDefaults:true`；
- 失败统一 `COMMON.VALIDATION_FAILED` 400 + field details；
- `response` 当前用于 OpenAPI 描述，不强制运行时响应校验；字段脱敏由响应边界执行；
- 路径参数/查询参数来自 HTTP 字符串，schema 应使用 string 或显式允许的类型；当前不做隐式类型转换；
- header 名称在 Fastify 中为小写，`headers` schema 使用小写字段名；
- `schemas/` 目录存放应用/扩展/数据库 schema，本节的 `RouteSchema` 是每个 API 路由自己的请求/响应契约；
- Schema 校验不是授权，授权在 schema 之前完成。

## OpenAPI 如何配置与实现

```ts
httpComponent({
  docs: {
    enabled: true,
    path: '/docs',
    title: 'Comlino API',
    version: '1.0.0'
  }
})
```

生成：

- `GET /docs`：简单 HTML 文档页；
- `GET /docs/openapi.json`：OpenAPI 3.1 文档；
- `docs.enabled` 默认关闭；开启后两者都是 `system` + `public` 路由；
- 生产可 `enabled:false`，或通过网关/网络策略保护。

实现来源：

- `ApiRegistry.list()` 是唯一事实来源；
- `buildOpenApi()` 读取 route id/method/path/summary/tags/access/schema；
- 非 public 路由写入 `bearerAuth` security；
- Result/native 使用不同 response schema；
- `stream` 生成 `application/octet-stream`，`sse` 生成 `text/event-stream`；
- `successStatus: 204` 不生成响应体 schema；
- `securitySchemes` 可覆盖默认 `bearerAuth`；
- 不使用 Fastify 内部 schema 作为文档来源。

也可以直接调用 `buildOpenApi()`：

```ts
import { buildOpenApi } from '@comlino/service/openapi'

const document = buildOpenApi(api.list(), {
  title: 'Comlino API',
  version: '1.0.0',
  description: 'Admin and Portal API',
  serverUrl: 'https://api.example.com'
})
```

## 拦截如何实现

| 位置 | 作用 |
|---|---|
| `onRequest` | 生成/校验 requestId、traceId，初始化 `request.comlino` |
| `onSend` | 写入 `x-request-id`、`nosniff`、`frame-options`、`referrer-policy`；SSE 在 `sendSse()` 中单独写 |
| `onRoute` | 拒绝未在 `ApiRegistry` 声明的业务路由；放行 Fastify 自动 OPTIONS/HEAD 和框架 static wildcard |
| `setNotFoundHandler` | `/api/*` 返回 Result 404；非 API 可静态/SPA |
| `setErrorHandler` | 统一异常映射、requestId、脱敏日志 |
| `handle()` | 认证、Scope、授权、校验、handler、字段策略、审计；handler 运行在 `withLogContext()` ALS 中 |
| `httpComponent.prepare()` | 注册 system routes、freeze registry、mount、ready、assert |
| `httpComponent` priority | 1000，保证业务组件先注册路由 |

实现位置：

- `packages/service/src/api/api-registry.ts`：`ApiRegistry` 校验、freeze、`matchPath`。
- `packages/service/src/security/index.ts`：`AccessGuard` 的认证/Scope/授权顺序。
- `packages/service/src/http/http-server.ts`：`configureHooks()`、`registerRoute()`、`handle()`、`prepare()`。
- `packages/service/src/validation/index.ts`：Ajv 编译/校验/字段错误。
- `packages/service/src/exception/index.ts`：异常到安全 Result。

业务代码不应使用 Fastify 的 `preValidation`/`preHandler` 绕过上述顺序；需要业务拦截器时，应在 handler 内或领域 Service 中增加限制，不能覆盖强制安全顺序。

## 测试

```bash
pnpm vitest run packages/service/test
```

当前约 58 个测试，覆盖未认证不执行 handler、资源授权、Scope 注入、query scope 只读限制、默认拒绝、400 body/header/timezone 校验、
路由声明/freeze/资源码/路径编码、OpenAPI result/native/stream/SSE/204、404、健康检查、审计与 captureFields、
未知异常不泄漏、native/SSE、CSRF、CORS wildcard、CSP、静态资源/SPA 和路径穿越。
