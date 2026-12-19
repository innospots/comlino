# 鉴权实现：链路、模型与各层校验

> 实现基线：2026-12-15（v0.3.0）
> 对应代码：`packages/base`、`packages/service`、`packages/console`、`packages/web`、`packages/admin`、`packages/portal`
> 设计前提见 [09 授权与 Scope](comlino-design-v1/docs/09-authorization-scope.md)

本文是**实现文档**：描述当前代码的真实行为。设计意图看 09，页面 DSL 约定看 15 与
`packages/web/README.md`。

---

## 0. 一句话模型

**用户 → 角色 → 资源 → 判定**。鉴权永远从服务端的会话身份出发，解析角色绑定、
取资源码、比对请求所需的资源。客户端提交的任何 scope、tenant、role 都只是**选择器**，
服务端必须重新校验。

四层校验，顺序固定，后者不能替代前者：

```text
1) 请求鉴权（API）      最终安全边界，默认拒绝
2) 页面鉴权（页面整体）  决定能否拿到页面 DSL
3) 节点过滤（页面内部）  决定哪些按钮/字段下发，仅影响展示
4) 菜单过滤（导航）      决定入口是否出现，仅影响展示
```

---

## 1. 实体关系

```mermaid
erDiagram
  APP ||--o{ USER : "identity per realm"
  USER ||--o{ CREDENTIAL : has
  USER ||--o{ SESSION : "logs in"

  USER ||--o{ MEMBERSHIP : joins
  TENANT ||--o{ MEMBERSHIP : contains
  TENANT ||--o{ WORKSPACE : contains
  WORKSPACE ||--o{ PROJECT : contains
  WORKSPACE ||--o{ WORKSPACE_MEMBER : contains
  USER ||--o{ WORKSPACE_MEMBER : joins

  ROLE }o--|| APP : "admin: tenantId=''"
  ROLE }o--|| TENANT : "portal: tenant-scoped"
  ROLE ||--o{ GRANT : "grants resources"
  RESOURCE ||--o{ GRANT : "targeted by"
  ROLE ||--o{ BINDING : "assigned via"
  USER ||--o{ BINDING : "subjectType=user"
  MEMBERSHIP ||--o{ BINDING : "subjectType=membership"

  PAGE ||--o{ SITEMAP_ENTRY : "routed by"
  SITEMAP_ENTRY ||--o{ MENU : "menu points at"
  PAGE ||--o{ NODE_ACCESS : "buttons/fields"
```

**读法**：`USER → MEMBERSHIP → BINDING → ROLE → GRANT → RESOURCE` 是授权链路；
`TENANT` 是最外层的业务隔离边界，工作空间和项目逐级缩小范围。`TenantType.ORGANIZATION` 只是租户类型元数据，不构成独立组织域或组织 Scope。工作空间成员关系用于成员管理，接口权限仍由 IAM 角色与作用域决定。


---

## 2. 授权链路（关系图）

```mermaid
flowchart LR
  subgraph Client["客户端（不可信）"]
    SEL["服务端 Session 数据域（权威）<br/>Cookie: comlino_tenant / workspace / project（仅镜像）<br/>URL query 忽略；header 仅服务身份或 any 兼容"]
  end

  subgraph Server["服务端（可信）"]
    AUTH["AuthProvider<br/>识别 principal"]
    CEIL["Principal.scopeKey<br/>凭据上限"]
    CLAMP["ScopePolicy<br/>realm 收敛"]
    IAM["IamService.authorize()"]
    ROLES["activeRoleIds()<br/>principal+scope→roleIds"]
    GRANTS["grants<br/>roleIds→resourceKeys"]
    POL["作用域谓词与 Grant 字段权限"]
    CTX["AuthorizationContext<br/>branded"]
  end

  SEL --> CLAMP
  AUTH --> CEIL
  CEIL --> CLAMP
  CLAMP --> IAM
  IAM --> ROLES
  ROLES --> GRANTS
  GRANTS --> POL
  POL --> CTX
```

三条约束，缺任一条都可能越权：

1. **身份**：`principal` 只来自会话/令牌，不接受请求体里的 user/role。
2. **scope 上限**：`Principal.scopeKey` 是凭据签发时绑定的上限（当前实现按 realm 绑定：
   admin → `system`，portal → `platform`）。客户端选的 scope 必须被它包含。
   这一层只挡住"跨层提权"（如 portal 令牌申请 `system`），**不锁具体租户**：
   `platform` 包含任意 `tenant`。租户级隔离由第 3 点的 membership 校验完成。
3. **资源**：必须有 `ALLOW` grant 且无 `DENY`；无声明即拒绝。解析 grant 前，
   `activeRoleIds()` 先用 `findActiveMembership(principal, scope.tenantId)` 校验 membership，
   查不到直接返回空角色集 —— 这才是"选别的租户"被拒的真正机制。

### 2.1 realm 允许的 scope

| realm | 允许 | 说明 |
|---|---|---|
| admin / standalone | `system`、`platform`、任意带 `tenantId` 的 scope | 运营接口只接受 system scope |
| portal | 仅带 `tenantId` 的 scope（`tenant` / `workspace` / `project`） | **不含 `platform`** |

portal 拒绝 `platform` 是必需的：若允许，portal 令牌就能在**完全没有租户过滤**的情况下
通过资源授权。`packages/service/test/http.test.ts` 有对应回归测试。Portal 请求未选择
数据域时解析为 `none`（fail closed），非 Portal realm 的无选择器默认仍为 `system`。

自定义 scope policy 与默认 realm policy 取交集。Project scope 的包含关系同时校验租户、父工作空间和项目。
路由还可在 `access` 之外声明 `dataScope`（`tenant` / `workspace` / `project` / 带原因的
`none`）；非 none 声明会在资源授权前经 `ScopeAccessHandler` 校验归属并签发带 brand 的
`VerifiedDataScope`。公开路由不能声明数据域，非 GET/HEAD 的 scoped 路由必须是 `resource`。

### 2.2 数据域怎么传到服务端：session 为权威、cookie 为镜像

浏览器里 `POST /api/auth/scope` 是唯一写入点，它先经 `ScopeAccessHandler` 校验归属，
再同时更新服务端 session 与返回的作用域 cookie：

```text
ptl_session / adm_session: tenant_id, workspace_id, project_id, scope_version, scope_updated_at
Cookie: comlino_tenant=t1; comlino_workspace=w1; comlino_project=p1   # 仅显示/兼容镜像
```

- **为什么不是 URL**：查询参数 `?tenantId=` / `?workspaceId=` / `?projectId=` 永远不参与
  作用域解析，避免随链接、书签、referer 或日志泄漏/篡改。
- **为什么不是 header 作为浏览器路径**：浏览器数据域以 session 表为准；header 仅保留给
  服务/系统身份或 `security.scopeHeaders: 'any'` 兼容模式。配置
  `security.scopeHeaders: 'service-only'` 时用户身份忽略 `x-comlino-*` 作用域 header。
- **session 与 cookie 不一致**：按 session 解析，记录 `SCOPE_STALE` 日志并通过
  `Set-Cookie` 回写镜像；手改 cookie 不能改变数据域。
- **切换是原子动作**：`ScopeAccessHandler` 校验 membership → workspace 属于该 tenant →
  project 属于该 workspace（缺省层级清除），失败返回 404 且不更新 session/cookie；
  成功后 session 字段与 `scope_version` 更新，返回新 cookie 与 `scopeVersion`。
- **旧 session 兜底**：`scope_version < 0` 的存量 session 首次按 cookie 兜底校验，
  通过后把验证结果写回 session，后续请求仍以 session 为准。
- **cookie 不是授权**：手改 cookie 指向别人的租户不会改变 session；资源授权仍由 IAM
  按有效角色绑定重新校验。
- **多个 cookie 必须是多个 `set-cookie` 头**。RFC 6265 不允许逗号折叠，浏览器只会保留
  其中一条（曾导致登录后 session/CSRF cookie 只剩一个）。
- **数据域行过滤**：IAM 不再生成 tenant/workspace/project 行谓词；`DataRepository`
  按实体继承级别与 `VerifiedDataScope` 强制过滤并填充归属字段，global 表使用
  `globalRepository()` 与显式过滤。

---

## 3. 一次 API 请求

```mermaid
sequenceDiagram
  autonumber
  participant C as Client
  participant H as HttpServer
  participant G as AccessGuard
  participant S as ScopePolicy
  participant I as IamService
  participant R as Repository

  C->>H: POST /api/iam/roles (cookie 或 bearer)
  H->>H: 解析 requestId / locale
  alt 不安全方法且带会话 cookie
    H->>H: verifyCsrf(headers)
    H-->>C: 403（无/错 x-comlino-csrf）
  end
  H->>G: authenticate()
  G-->>H: principal（+ 可选 session dataScope；失败即 401）
  H->>H: session dataScope 为权威；cookie 解析为镜像；忽略 query
  opt 路由声明非 none dataScope
    H->>H: ScopeAccessHandler.verify() 归属校验并签发 VerifiedDataScope
  end
  Note over G,S: scope clamp 只作用于 resource 路由<br/>authenticated 路由不收敛（租户自发现需要）
  G->>S: allows(principal, scope)?
  S-->>G: 否 → 403 SCOPE.ACCESS_DENIED
  G->>I: authorize(resource, requiredScope)
  I->>I: activeRoleIds(principal, scope)
  Note over I: 先校验 membership ACTIVE<br/>且 tenant.status=ACTIVE
  I->>I: grants(roleIds, resource) → ALLOW/DENY（不生成数据域行谓词）
  I-->>G: AuthorizationContext（branded）
  G-->>H: 校验 scope 不放大 + brand
  H->>H: 校验请求 schema
  H->>R: handler（DataRepository 按实体继承 + VerifiedDataScope 过滤）
  R-->>H: 数据（已按数据域过滤）
  H-->>C: Result 信封 + cache-control: no-store
```

关键点：

- **CSRF 只保护 cookie 认证**。带 `authorization` 的请求豁免，因为跨站页面
  无法附加它们。
- **两处解析**：普通请求先由 session/cookie/header 解析选择器，再由
  `ScopeAccessHandler` 在 `dataScope` 路由上校验归属并签发 `VerifiedDataScope`；
  cookie 解析不通过不报错（跳过 malformed cookie），header 解析失败返回
  `SCOPE.INVALID_SCOPE`。
- **401 与 403 分流**：未登录 401（客户端可跳登录），已登录无授权 403，非成员或不属于
  当前链路的数据域目标返回 404，停用目标返回 403。
- **未声明的路由不挂载**：`ApiRegistry` 在 listen 前 freeze，`onRoute` 拒绝未声明路由，
  所以不存在"忘了加鉴权"的接口。
- **native 响应默认 `no-store`**：`/api/sitemap`、`/api/pages/:id` 是**个性化**响应，
  不能被共享代理缓存给别的身份。

### 3.1 路由访问声明矩阵

| 声明 | 语义 | 典型用途 |
|---|---|---|
| `public` | 匿名可达，handler 自行判定 | 登录、sitemap、页面/片段 |
| `authenticated` | 必须登录，无资源要求 | `/api/auth/me`、租户自发现 |
| `resource` | 登录 + 持有资源 + scope 匹配 | 所有业务接口 |
| `service` / `internal` | 仅 service/system 身份 | 后台任务、跨插件调用 |

`packages/admin/test/admin-realm.test.ts` 用**显式白名单**锁定所有 `public` 路由：
新增无鉴权接口必须同时改这份清单，不能悄悄上线。

---

## 4. 登录、令牌与 scope 上限

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant A as /api/auth/login
  participant ID as IdentityService
  participant DB as Session

  B->>A: POST {username, password}
  A->>ID: login()
  ID->>ID: 校验密码（Argon2id）
  ID->>DB: 写 session（hash、expiresAt、csrfHash、数据域字段、scopeVersion）
  ID-->>A: { token, csrfToken, expiresAt, scope, dataScope }
  A-->>B: Set-Cookie 两会话与 CSRF（+ 偏移后的作用域镜像 cookie）
  Note over B: comlino_session 为 HttpOnly（脚本不可读）<br/>comlino_csrf 可被页面读取
```

- **session 令牌**只存摘要，明文只返回一次；session 同时保存当前数据域
  `tenant_id`/`workspace_id`/`project_id` 与 `scope_version`。仅有一个 ACTIVE 租户成员
  关系时登录默认选中该租户，否则 `dataScope.level = 'none'`。
- **scope 上限由 realm 决定**：`admin → system`，`portal → platform`。响应里返回给客户端
  只是告知，服务端每次请求都重新校验。
- **client 端镜像**：登录响应返回 `dataScope`，`POST /api/auth/scope` 返回 `dataScope`、
  `scopeVersion` 与新的镜像 cookie；普通请求响应带 `x-comlino-scope-version`。cookie 与
  session 不一致时按 session 解析并回写 cookie（`SCOPE_STALE`）。
- **CSRF 采用双提交**：会话 cookie 是 `HttpOnly`（脚本读不到），CSRF cookie 故意可读；
  跨站页面能"带上"cookie，但读不到 token，因此伪造不出 `x-comlino-csrf`。
- **登出幂等且公开**：`POST /api/auth/logout` 是 `public`，因为过期会话也必须能清掉
  cookie。吊销未知令牌是空操作，响应无条件清除两个 cookie。
- **cookie 失效时 CSRF 放行**：cookie 背后没有有效会话时没有可保护的权限，
  拒绝只会让客户端卡在"清不掉 cookie"的死角。

---

## 5. 页面加载与节点过滤

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant S as GET /api/sitemap
  participant P as GET /api/pages/:id
  participant W as WebHostService
  participant L as PactorResourceLoader
  participant F as filterPage()

  B->>S: 拉取 sitemap
  S->>W: mergedSitemap(context)
  W->>W: permissions = iam.effectiveResourceCodes()
  W->>L: pages + menus
  W->>W: 页面可见 = 页面access ∧ pageResources ∧ 菜单resource<br/>（每个声明的资源都必须持有）
  W-->>B: pages(仅可见) + menus(已裁剪) + permissions

  B->>P: 打开页面（菜单驱动路由）
  P->>W: pageResource(id, context)
  W->>L: 取页面 DSL
  W->>W: 授权：页面 access ∪ pageResources（401/403/404）
  W->>F: filterPage(dsl, {permissions, routeAccess})
  F->>F: 按钮/动作/字段/数据源逐个判定
  F-->>W: 过滤后的 DSL（access 已剥离）
  W-->>B: PageResource（cache-control: no-store）
```

### 5.1 节点过滤的判定流程

```mermaid
flowchart TD
  N["节点/动作"] --> HAS{"有 access?"}
  HAS -- 否 --> EV{"事件链里有 request?"}
  HAS -- 是 --> RES["resource + requests<br/>→ 所需资源码"]
  RES --> OK{"全部持有?"}
  OK -- 否 --> DENY["按 denied 策略<br/>hidden / disabled / readonly"]
  OK -- 是 --> EV
  EV -- 否 --> KEEP["保留"]
  EV -- 是 --> ROK{"逐条经 ApiRegistry.accessOf<br/>解析并校验"}
  ROK -- 解析不到 --> DROP["失败关闭：删除"]
  ROK -- 有资源缺失 --> DROP
  ROK -- 全部通过 --> KEEP

  KEEP --> TYPE{"节点类型"}
  TYPE -- Button --> KEEPB["保留 + 原生 permission 码"]
  TYPE -- Form --> KEEPF["保留，被拒事件禁用"]
  TYPE -- 其它 --> KEEPG["保留，移除被拒事件"]
```

规则要点：

| 情形 | 结果 |
|---|---|
| `Button` 的事件链（`request`/`call`/`if`/overlay 内嵌）任一被拒 | **整颗移除** |
| `Form` 提交被拒 | 保留但 `disabled`，字段仍可读 |
| 容器只某个事件被拒 | 保留节点，移除该事件 |
| 页面级 `http` dataSource 命中被拒接口 | 整条 dataSource 移除 |
| `access.requests` 解析不到路由 | **失败关闭**（不渲染无保护的按钮） |
| 字段白名单 `access.fields` | 表格列/表单字段按白名单裁剪，可逐字段加资源 |

`access` 是**宿主字段**，永不下发给客户端（Pactor 节点 schema 是
`additionalProperties: false`，透传会让整页校验失败）。放行节点会额外带上 Pactor 原生
`permission`，客户端用同一份权限码复核——这是纵深防御，不是授权依据。

**节点过滤只影响展示。** 接口和数据层仍然独立校验每一次请求。

### 5.2 片段

`/api/fragments/:id` 是 `public` 路由，但匿名只能取到被某个 `public` 页面引用的片段；
已登录调用方拿到与页面相同的节点过滤结果，因此片段不能绕过页面夹带受限按钮。

---

## 6. 资源授权的写入（防越权委托）

```mermaid
sequenceDiagram
  autonumber
  participant O as 运营（持 iam.role:grant）
  participant E as PUT /api/iam/roles/:id/grants/keys
  participant C as assertCanDelegate
  participant I as IamService

  O->>E: { resourceKeys: [...] }
  E->>E: guard: 需要 iam.role:grant
  E->>C: 校验授予者是否自己持有这些资源
  C->>I: effectiveResourceCodes(principal, scope)
  alt 有自己不具备的资源
    C-->>O: 403（拒绝越权委托，事务未开始）
  else 全部持有
    E->>I: setGrants()（事务内整体替换）
    I-->>O: ok
  end
```

`iam.role:grant` 只证明"可以改授权"，不证明"可以授予任意资源"。没有这一步，运营可以给
自己的角色加上 `operations.tenant:disable`，完成提权。

---

## 7. 菜单可见性

菜单**不是**授权，只是入口：

```text
声明资源集合 = {页面 access.resource?, pageResources?, 菜单 resource?}

若集合非空  → 匿名不可见；否则要求 每个 code 都被持有（合取）
若集合为空  → 页面声明 public 即可见，或已登录即可见
```

三者是**合取**：任一声明未满足就不可见。这样菜单不能"少写一条 resource"就放行一个原本
受保护的页面；反过来，给 public 页面加一条 `pageResources` 就能把它收紧成受保护页面。
分组在子项全被过滤后整体移除。

---

### 7.1 资源目录声明

资源码是授权身份，展示名称和分组是目录元数据，二者分离：

```yaml
apiVersion: comlino.resources/v1
kind: ResourceCatalog
metadata:
  catalogId: example.profile.portal
  version: 0.1.0
  displayName: { zh-CN: 个人资料, en: Profile }
domains:
  - key: profile
    displayName: { zh-CN: 个人资料, en: Profile }
    modules:
      - key: preference
        displayName: { zh-CN: 个人偏好, en: Preference }
        resources:
          - code: example.profile.preference:read
            displayName: { zh-CN: 查看个人偏好, en: View preference }
            group: view
          - code: example.profile.preference:update
            displayName: { zh-CN: 修改个人偏好, en: Update preference }
            group: operation
```

- `catalogId` 是目录归属标识，不使用 `pluginId`，避免与 Cordis 组件/扩展混淆。
- 层级固定为 `catalog → domain → module（功能对象）→ resource（view/operation）`。
- 声明只提供目录展示，不授予权限；资源码仍由 `registrar.resources(...)` 声明。
- 内置 `@comlino/admin` / `@comlino/portal` 在包根提供 `resource-catalog.yaml`，应用启动时读取依赖包目录。
- 扩展在制品根、`resources/` 或 `META-INF/innos-resources/` 提供 `resource-catalog.yaml`，由扩展部署加载。
- 声明中的未知资源码、重复资源码会导致启动失败；realm capability 裁剪后不引用的资源不会进入当前目录。

## 8. 初始化数据

启动时执行的 `config/bootstrap/{roles,users}.yaml`：

```text
roles.yaml  → 创建/更新角色 → setGrants(resources)
              administrator: true ⇒ 授予该 realm 全部资源
users.yaml  → 创建用户（已存在则不改密码）→ createBinding(scope: system)
```

| 校验 | 位置 |
|---|---|
| 角色声明的资源必须在 catalog 中 | `packages/admin/test/admin-realm.test.ts` + `examples/admin-portal/tests/authorization.test.ts` |
| 用户绑定的角色必须已声明 | 同上 |
| 幂等（重复启动不重复写） | `bootstrapAdmin` / `bootstrapPortal` |

Admin 示例账号：`admin / Admin12345`（`sys_admin`，administrator）、
`opt01 / Opt12345`（`operator`，受限）。

---

## 9. 越权路径与对应拦截

| 越权尝试 | 拦截点 | 结果 |
|---|---|---|
| 匿名直接输入非 public 页面 URL | 页级授权 | 401 |
| 已登录直接输入未授权页面 URL | 页级授权 | 403 |
| 隐藏按钮 → 直接调接口 | 接口 `access: resource` | 403 |
| Portal 令牌申请 `x-comlino-scope: system` | `ScopePolicy` | 403 SCOPE.ACCESS_DENIED |
| 令牌属于租户 A，访问租户 B 数据 | `ScopeAccessHandler` 校验 membership/父链失败 | 404 |
| 手改 `comlino_tenant` cookie 指向 B | session 数据域为 A；cookie 仅镜像并回写 | 仍只返回 A，记录 `SCOPE_STALE` |
| URL 带 `?tenantId=B` | 查询参数永不参与数据域解析 | 忽略 B |
| 跨租户读他人数据 | `ScopeAccessHandler`/`DataRepository` 按实体继承与 `VerifiedDataScope` 强制隔离 | 404 |
| 运营给自己加未持有资源 | `assertCanDelegate` | 403 |
| 匿名访问 admin 账号注册 | `allowRegister: false` | 401 |
| 跨站伪造写请求 | `verifyCsrf` | 403 |
| 访问未声明路由 | `ApiRegistry` freeze + `onRoute` | 启动失败/404 |
| 共享代理缓存他人 sitemap | `cache-control: no-store` | 不缓存 |

---

## 10. 代码索引

| 层 | 文件 |
|---|---|
| Scope / 类型 | `packages/base/src/scope.ts`、`packages/base/src/identity.ts` |
| 认证/授权端口 + AccessGuard + ScopePolicy | `packages/service/src/security/index.ts` |
| 数据域归属校验 + DataRepository | `packages/service/src/security/scope-access-handler.ts`、`packages/core/src/database/{data-repository,entity-scope}.ts` |
| Session 数据域字段与切换 | `packages/console/src/identity/service/identity.service.ts`、`packages/portal/src/identity/handler/switch-scope.handler.ts` |
| 路由声明与 access | `packages/service/src/api/api-registry.ts`（含 `accessOf`） |
| HTTP 装配、CSRF 接入、native/result 响应 | `packages/service/src/http/component.ts`、`packages/service/src/http/http-server.ts`、`packages/service/src/http/response.ts` |
| IAM 引擎 | `packages/console/src/iam/service/iam.service.ts`、`packages/console/src/iam/domain/entity/` |
| 身份与 CSRF 校验 | `packages/console/src/identity/service/identity.service.ts` |
| 端点与资源声明 | `packages/admin/src/<feature>/endpoint/`、`packages/portal/src/<feature>/endpoint/` 及各自的 `resources.ts` |
| 页面授权 + 节点过滤 | `packages/web/src/host/service.ts`、`packages/web/src/host/page-filter.ts` |
| 运行时路由 | `packages/web/src/host/endpoint/` |
| 客户端 CSRF | `packages/ui-modules/src/csrf.ts` |
| 前端适配器 | `examples/admin-portal/apps/*/src/web/host/http-adapter.ts` |

## 11. 测试索引

| 关注点 | 测试 |
|---|---|
| 页面/菜单/片段授权、节点过滤 | `packages/web/test/page-filter.test.ts` |
| 全量页面 DSL 过滤后仍能通过 Pactor 校验 | `packages/web/test/page-dsl.test.ts` |
| 路由 access 声明与 public 白名单 | `packages/admin/test/admin-realm.test.ts` |
| 端到端：登录→菜单→页面→按钮→接口 | `packages/admin/test/admin-realm.test.ts` |
| CSRF 双提交、bearer 豁免、启动强校验 | `packages/console/test/csrf.test.ts` |
| scope 收敛（realm / 凭据上限） | `packages/service/test/http.test.ts` |
| bootstrap 角色/资源/绑定落库 | `packages/admin/test/admin-realm.test.ts` |
| 角色资源绑定与授权表一致 | `examples/admin-portal/tests/authorization.test.ts` |
