# 租户 / 工作空间 / 项目数据隔离：现状与设计方案（通俗版）

- 版本：v0.12（设计稿；P0/P1 已完成，P2 核心与收口检查已落地，P2 可选加固与 P3 未实现）
- 日期：2026-12-14
- 范围：`@comlino/base`、`@comlino/service`、`@comlino/core/database`、
  `@comlino/console`、`@comlino/portal`、`@comlino/admin`、`@comlino/web`、`@comlino/cli`
- 不在范围：业务应用工程（应用侧自己的 global 表由应用侧显式约束）

> 本文按“先讲人话，再讲实现”的方式写。第 0-4 节不需要看代码也能读懂；第 5 节以后
> 才是接口、表结构和改动清单。

---

## 0. 一页看懂

### 0.1 一句话结论

框架现在能“帮忙过滤”，但不能“保证你过滤了”。  
这次要把它改成：**数据域写进 session 表，cookie 只做镜像；URL 一律不许带隔离参数；
每个请求先过一个专门的“归属校验 Handler”，再查数据。**

### 0.2 现在 vs 目标

| 事项 | 现在 | 目标 |
| --- | --- | --- |
| 隔离参数从哪来 | cookie 优先；`GET` 还能用 `?tenantId=` 覆盖；header 也能改 | 浏览器请求以 session 表为准，cookie 只做镜像；服务身份才允许专用 header；URL 参数一律忽略 |
| 谁证明“这个用户属于这个团队” | `resource` 路由由 IAM 顺带查成员；`authenticated` 路由完全不管 | 单独的 `ScopeAccessHandler` 每个请求都查，查不到就拒绝 |
| 切换团队 | 只改 3 个 cookie | 先校验归属，再改 session 表，再改 cookie，三件事一起成功 |
| 查询会不会自动带租户条件 | 用 `boundaryRepository(entity, {})` 就是全表；忘了也不报错 | 按业务声明的数据域自动处理：租户表加租户条件，全局表不加；不该加的不会乱加，该加的漏不掉 |
| 写数据能不能指定别人的租户 | `BoundaryRepository.create` 可以写入别的 `tenantId` | 归属字段只由服务端填写，请求体里出现就拒绝 |
| 绕过框架 | `db.em()` / `db.raw` 随便用 | 只有显式的 `runAsSystem(reason)` 能绕过，并且写审计 |

### 0.3 这次必须改的三件事

1. **URL 参数彻底禁用**：`?tenantId=`、`?workspaceId=`、`?projectId=` 不再参与作用域解析。
2. **session 表存“当前数据域”**：登录、切换、请求都以 session 表为准；cookie 只为了让
   浏览器知道“现在选的是哪个团队”，不作为授权依据。
3. **单独的归属校验 Handler**：每次请求先查“这个用户是不是这个团队的成员、这个空间/
   项目是不是属于这个团队”，通过后才进入业务。

### 0.4 用六句话记住整个设计

1. 登录后，服务端在 session 表里记住“这个人在哪个团队/空间/项目”。
2. 浏览器 cookie 只是显示用的门牌，改它没用。
3. URL 里带 `?tenantId=` 一律当没看见。
4. 每个请求先过 `ScopeAccessHandler`，查清楚“这东西是不是你的”。
5. 切换团队时，session 表和 cookie 一起改，缺一个都不行。
6. 查数据用 `DataRepository`：租户表自动加“WHERE 租户=...”，全局表不加条件；写数据自动填归属。

---

## 1. 先统一几个词

| 词 | 本文里的意思 | 例子 |
| --- | --- | --- |
| 数据域 | 一份数据属于谁：租户 / 工作空间 / 项目 | 订单属于“团队 A / 空间 A1 / 项目 A1-1” |
| 租户（tenant） | 最外层隔离边界，相当于一个公司/团队 | 张三属于团队 A、团队 B |
| 工作空间（workspace） | 租户下面的一层分类 | 团队 A 下有“华东区”“华南区” |
| 项目（project） | 工作空间下面的一层分类 | 华东区下有“授信项目 1” |
| session（会话） | 用户登录后，服务端保存的一条登录记录 | `ptl_session` 表里的一行 |
| cookie | 浏览器每次请求自动带上的小纸条 | `comlino_session`、`comlino_tenant` |
| Handler | 专门处理一件事的函数，一个文件只做一件事 | `switch-scope.handler.ts` |
| 归属校验 | 查“这个东西是不是你的” | 张三能不能看团队 B 的订单 |

一句话理解：**session 是户口本，cookie 是门牌，URL 是路人口中的话。户口本最可信，门牌
可以换，路人的话不能信。**

---

## 2. 现在的框架是怎么做的

### 2.1 一次普通请求发生了什么

以 Portal 的 `GET /api/cp/orders` 为例：

```
浏览器
  │ 带上 cookie: comlino_session=...; comlino_tenant=t1; comlino_workspace=w1
  ▼
1. 认证：IdentityService 用 comlino_session 查 ptl_session 表，得到用户
2. 解析作用域：parseScopeSelector 从 cookie 读 t1/w1，写进 request.context.scope
3. 授权：
   - 如果路由是 resource：IAM 查“用户是不是 t1 的成员”，再查角色/资源码
   - 如果路由是 authenticated：直接放行，不查任何归属
4. 业务 handler：从 request.context.scope 取 tenantId/workspaceId
5. 查库：业务自己决定用哪个仓库
   - 用 TenantRepository：自动加 tenant_id = t1
   - 用 boundaryRepository(Order, {})：不加任何条件
   - 用 db.em()：完全看业务自己写什么 SQL
```

### 2.2 问题出在哪

| 问题 | 人话解释 | 代码位置 |
| --- | --- | --- |
| 作用域不是“已验证”的 | cookie 里写 `t2`，框架只负责解析，不负责证明 t2 是你的 | `request-context.ts:97-134` |
| `authenticated` 路由没人查归属 | 只要登录了，`?tenantId=t2` 就直接进业务 | `access-guard.ts:204-206` |
| URL 能改作用域 | `GET` 请求的 `?tenantId=` 会覆盖 cookie | `http-server.ts:427-438` |
| 仓库可以不设边界 | `boundaryRepository(Order, {})` 等于全表查，且不报错 | `repository.ts:425-484` |
| 写入能指定别人租户 | 边界是 t1，但 body 里带 `tenantId: t2` 时写入 t2 | `repository.ts:554-569` |
| session 表没有数据域 | 登录记录只存用户和过期时间，不存“当前选的是哪个团队” | `session.entity.ts:13-43` |
| 切换只改 cookie | `POST /api/auth/scope` 只返回 3 个 `Set-Cookie`，不写 session | `switch-scope.endpoint.ts:70-83` |
| 层级不够时静默降级 | tenant 作用域下创建 workspace 数据，`workspaceId` 为空也不报错 | `repository.ts:393-398` |
| 全局表被硬塞租户条件 | IAM 的 `rowPredicate` 固定生成 `tenantId`，没有租户字段的平台表走 `resource` 路由会直接报错 | `iam.service.ts:140-165` |

### 2.3 一个具体例子

张三属于团队 A，不属于团队 B。

- 现在：他把 `comlino_tenant` 改成 `B`，调用 `GET /api/cp/orders`。
  - 如果这个接口是 `resource` 路由：IAM 查成员失败 → 403，挡住了。
  - 如果这个接口是 `authenticated` 路由：框架不查成员 → 业务如果直接拿
    `context.scope.tenantId` 去查，就会查团队 B 的数据。
- 目标：不管什么路由，先过 `ScopeAccessHandler`，发现张三不是 B 的成员 → 404/403，
  业务 handler 根本不会执行。

---

## 3. 目标规则（五条硬规则）

### 规则 1：URL 里永远不带隔离参数

- `?tenantId=`、`?workspaceId=`、`?projectId=` 一律忽略。
- 为什么：URL 会进浏览器历史、日志、Referer、监控系统；把“我是哪个团队”放在 URL 里，
  既容易泄露，也容易被人手动改。
- 兼容：旧页面如果用了 query 参数，迁移期先记警告日志，不生效；不要静默兼容。

### 规则 2：cookie 是门牌，session 表是户口本

- `comlino_session`：证明“你是登录用户”，这个不变。
- `comlino_tenant` / `comlino_workspace` / `comlino_project`：只用来让前端知道“当前选的是
  哪个团队”，以及给旧代码一个过渡期兜底。
- **服务端判断数据域时，只信 session 表里的字段。**
- cookie 和 session 不一致怎么办？
  - 以 session 为准；
  - 响应里顺手把 cookie 改回去（`Set-Cookie`）；
  - 记一条 `SCOPE_STALE` 日志，方便排查。
- 为什么：cookie 在用户电脑上，用户可以改；session 在服务端，用户改不了。

### 规则 3：切换团队 = 改户口本 + 改门牌

切换必须是一个完整动作：

1. 校验：新团队/空间/项目是不是你的；
2. 改 session 表：写入新的 `tenant_id`、`workspace_id`、`project_id`，版本号 +1；
3. 改 cookie：返回新的 3 个 `Set-Cookie`；
4. 记审计：谁从哪个团队切到哪个团队。

任何一步失败，整个切换失败，不能出现“session 改了、cookie 没改”或反过来。

### 规则 4：每个请求都要有人查证件

- 新增一个专门的 `ScopeAccessHandler`（归属校验 Handler）。
- 只要路由声明了“需要数据域”，就必须先过它。
- 它查这些东西：
  1. 用户是不是这个租户的 ACTIVE 成员；
  2. 租户是不是 ACTIVE；
  3. 工作空间是不是属于这个租户、是不是 ACTIVE；
  4. 项目是不是属于这个工作空间、是不是 ACTIVE；
  5. 需要的话，再查用户是不是这个工作空间/项目的成员；
  6. 请求的数据域不能超过 session 允许的上限。
- 查不到就返回 404（不是 403），避免告诉攻击者“这个团队存在，只是你没权限”。

### 规则 5：按业务实际的数据域处理，不一刀切

- **不是所有业务都有租户，也不是所有租户都有工作空间/项目。** 每张表、每个接口按自己的
  实际业务声明数据域：
  - 平台目录（产品、模板、已发布 Agent）：全局表，不加租户条件；
  - 订单、账单、成员：租户表，加租户条件；
  - 空间配置、空间成员：工作空间表，加租户 + 工作空间条件；
  - 项目文档、项目成员：项目表，加租户 + 工作空间 + 项目条件。
- 业务不再手写 `where tenantId = ...`，统一用 `DataRepository`；它按**实体继承关系声明的
  数据域**决定加不加条件，不是按接口或全局配置一刀切。
- 查询时自动加当前数据域条件；全局表不加。业务传入的 where 只能继续收窄。
- 创建时自动填归属字段；请求体里出现这些字段直接拒绝。
- 如果当前数据域比表要求的层级浅（比如表是工作空间级，但用户只选到租户级），
  直接报错，不能“查全部工作空间”或“写一条没有工作空间的数据”。
- 全局表必须显式声明为全局（带理由），不能因为“忘了加字段”就变成全局表。

---

## 4. 目标流程

### 4.1 登录

```
用户名 + 密码
  ▼
校验密码，创建 session 行
  ▼
给 session 选一个默认数据域（按业务需要，不强制）：
  - 业务是纯全局的（比如只浏览公开产品目录）→ 不选，session 三个字段为空也正常
  - 业务需要租户，且只有一个 ACTIVE 团队 → 默认选这个团队
  - 有多个团队 → 先不选，等前端让用户选
  - 一个都没有 → 不选
  ▼
写 cookie：comlino_session + 数据域 cookie（与 session 一致；没选的项清空）
  ▼
返回用户信息 + 当前数据域
```

### 4.2 普通请求（读数据）

```
请求带 comlino_session
  ▼
认证：查出用户 + session 里的 tenant/workspace/project
  ▼
路由声明的数据域：
  - 全局路由（产品目录等）：跳过归属校验，直接用全局仓库
  - 租户/空间/项目路由：ScopeAccessHandler.verify(...)
      ├─ 不是成员 / 团队停用 / 空间不属于团队 → 404 或 403
      └─ 通过 → 得到 VerifiedDataScope（带防伪标记，业务不能伪造）
  ▼
资源授权（只有 resource 路由才做）：这个用户有没有这个资源码
  ▼
业务 handler：用 request.dataScope 查询
  ▼
DataRepository 按实体声明的级别处理：
  - 全局表：不加条件
  - 租户表：WHERE tenant_id = ...
  - 空间表：WHERE tenant_id = ... AND workspace_id = ...
  - 项目表：WHERE tenant_id = ... AND workspace_id = ... AND project_id = ...
```

### 4.3 切换团队

```
POST /api/auth/scope  { tenantId, workspaceId?, projectId? }
  ▼
认证（必须有 session）
  ▼
ScopeAccessHandler.verify(用户, 目标数据域, 目标层级)
  ├─ 不通过 → 404/403，什么都不改
  └─ 通过
  ▼
一个事务里：
  UPDATE session SET tenant_id=?, workspace_id=?, project_id=?, scope_version=scope_version+1
  ▼
返回 Set-Cookie（3 个数据域 cookie）+ 新版本号
  ▼
记审计：SCOPE_SELECTED
```

### 4.4 写数据

```
POST /api/cp/orders  { productId, amount, tenantId: "别人的团队" }
  ▼
认证 + ScopeAccessHandler（同读请求）
  ▼
DataRepository.create(data)
  ├─ 发现 data 里有 tenantId → 抛 SCOPE_FIELD_FORBIDDEN
  ├─ 自动填 tenant_id = 当前租户
  └─ 自动填 workspace_id / project_id（按表层级）
  ▼
写库 + 审计
```

---

## 5. 详细设计

### 5.0 先按业务定数据域，不要一把尺子量所有表

配套的逐表清单见 `docs/tenant-data-scope-inventory.md`（已按框架现有实体归类）。

这是整个设计的前提：**数据域是业务属性，不是全局开关。** 先决定每张表属于哪一类，
再谈隔离。

| 业务形态 | 典型表 | 实体基类 | 表里有啥 | 路由声明 | 查询行为 |
| --- | --- | --- | --- | --- | --- |
| 平台全局 | 产品、模板、已发布 Agent、字典 | `ApplicationScopedEntity` / `BaseEntity`（不继承租户基类） | 没有 tenant/workspace/project | 不声明，或显式 `require: 'none'` + 理由 | 不加数据域条件 |
| 租户级 | 订单、账单、成员、邀请 | `TenantEntity` | `tenant_id` | `require: 'tenant'` | 加 `tenant_id` |
| 工作空间级 | 空间配置、空间成员 | `WorkspaceEntity` | `tenant_id + workspace_id` | `require: 'workspace'` | 加 `tenant_id + workspace_id` |
| 项目级 | 项目文档、项目成员 | `ProjectEntity` | `tenant_id + workspace_id + project_id` | `require: 'project'` | 加三个条件 |
| 用户私有 | 收藏、草稿、个人设置 | `OwnedEntity` + 全局/租户 | `owner_type + owner_id` | 按业务定 | 数据域 + `owner_id` 行规则 |

几条容易搞混的点：

0. **职责边界**：框架只自动约束“继承了 `TenantEntity` / `WorkspaceEntity` /
   `ProjectEntity`”的实体。没有继承的 global 表，框架不加数据域条件，由应用侧用
   `globalRepository()` + 自己的显式查询条件保证访问一致性；框架只提供能力，不替应用猜业务。
1. **全局表不是“忘了加 tenant_id 的表”**。全局表不要继承 `TenantEntity` /
   `WorkspaceEntity` / `ProjectEntity`，用 `ApplicationScopedEntity` 或 `BaseEntity`。
   **实体继承关系就是唯一依据**：继承了租户基类就必须加租户条件，没继承就不加；
   不提供 `SCOPE_LEVEL` 之类的配置开关，避免“表里有字段但被配置成全局”或反过来。
2. **同一个接口可以同时查全局表和租户表**。比如下单：查全局产品表 + 写租户订单表。
   路由声明 `require: 'tenant'`；产品仓库是全局的，不加条件；订单仓库自动加租户条件。
3. **没有工作空间/项目的租户，不需要造一个默认空间**。session 里只存 tenantId，
   工作空间级/项目级接口自然不可用；租户级接口不受影响。
4. **用户私有数据是另一个维度**，不是第四层租户。它可以落在全局表，也可以落在租户表，
   通过 `owner_id` 行规则控制，不强行塞进 workspace/project。
5. **实体级别是权威**。一个租户级表不能因为接口声明了 workspace 就变成空间级；
   接口只能要求“至少多细”，不能把表的级别改细或改粗。

### 5.1 session 表新增“当前数据域”

现在 `SessionBase` 只有用户、哈希、过期时间等字段
（`packages/console/src/identity/domain/entity/session.entity.ts:13-43`），
没有“当前选的是哪个团队”。需要加：

```ts
export abstract class SessionBase extends BaseEntity {
  // ...原有字段...

  /** 当前数据域：三个都可空，表示还没选。 */
  @Property({ type: 'string', length: 32, nullable: true })
  tenantId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  workspaceId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  projectId?: string

  /** 每次切换 +1；前端用它判断“数据是不是旧的”。 */
  @Property({ type: 'integer' })
  scopeVersion = 0

  @Property({ type: 'datetime', nullable: true })
  scopeUpdatedAt?: Date
}
```

涉及两张表（`SessionBase` 是抽象基类）：

- `ptl_session`（`packages/portal/src/identity/domain/entity/portal-session.entity.ts:13`）
- `adm_session`（`packages/admin/src/identity/domain/entity/admin-session.entity.ts`）

需要为 SQLite / MySQL / PostgreSQL 各写一份迁移，并重新生成 DDL。  
不加物理外键（遵守现有跨域约束），归属由 Handler 在应用层校验。

迁移细节：已有 session 行的 `scope_version` 先设为 `-1`（表示“旧会话，还未迁移”）；
新登录写 `0`。请求阶段只有在 `scope_version < 0` 时才允许用 cookie 兜底一次，
兜底校验通过后把版本置为 `1`。这样不会把“新登录但还没选团队”误判成旧会话。

### 5.2 认证时把 session 里的数据域带出来

现在 `AuthProvider.authenticate()` 只返回 `Principal`，没有 session 信息
（`packages/service/src/security/access-guard.ts:90-94`）。需要扩展一个可选方法，
不破坏现有实现：

```ts
export interface AuthenticatedIdentity {
  principal: Principal
  session?: {
    id: string
    /** 当前数据域，定义见 5.3；读 session 行的三个字段。 */
    dataScope: DataScope
  }
}

export interface AuthProvider {
  authenticate(request: AuthenticationRequest): Promise<Principal | undefined>

  /** 新增：能拿到 session 数据域的实现就实现它；没有就退回 authenticate。 */
  authenticateIdentity?(request: AuthenticationRequest): Promise<AuthenticatedIdentity | undefined>
}
```

`IdentityService` 的实现要点：

- 用 `comlino_session` 查出 session 行后，把 `tenantId/workspaceId/projectId/scopeVersion`
  一起返回；
- 如果旧 session 还没有这些字段（迁移期，`scopeVersion < 0`），返回空数据域，由请求阶段
  用 cookie 兜底一次；Handler 校验通过后回写 session 并把版本置为 `1`；
- 新登录即使没选团队，`scopeVersion` 也是 `0`，**不走 cookie 兜底**，避免旧 cookie 串到
  新会话；
- 不要从 cookie 的 `comlino_tenant` 取数据域作为正常路径，cookie 只用于旧 session 的兜底。

`AccessGuard` / `HttpServer` 改成优先调用 `authenticateIdentity`；拿不到 session 时
（例如服务令牌）再走现有逻辑。

### 5.3 作用域来源：URL 禁止、cookie 镜像、session 权威

把现在的 `parseScopeSelector` 拆成两步：

**第一步：找 session**

- 从 `comlino_session` cookie（或 `Authorization: Bearer`）找到 session；
- 认证阶段已经查过 session，直接把结果带下来，避免查两次。

**第二步：决定数据域**

优先级从高到低：

| 优先级 | 来源 | 适用场景 |
| --- | --- | --- |
| 1 | session 表里的 `tenantId/workspaceId/projectId` | 浏览器登录用户（正常路径） |
| 2 | 旧 session 没有数据域时，cookie 里的值 | 迁移期兜底；校验通过后回写 session |
| 3 | `x-comlino-scope` / `x-comlino-tenant` 等 header | 只允许服务身份（`principal.kind === 'service'`） |
| 4 | 不选 | `none`，需要数据域的接口返回 403 |

**明确删除**：`?tenantId=` / `?workspaceId=` / `?projectId=` 不再读取。
`parseScopeSelector` 的 `query` 入参和 `http-server.ts:436-437` 的 query 传递一起删掉；
`packages/service/test/http.test.ts:209-223` 的“query scope only for read-only methods”
测试要改成“query 永远不生效”。

新增 `DataScope` 类型，和现有 `Scope` 并存：

```ts
/** 当前请求“选到了哪一级”，none 表示还没选。 */
export type DataScopeLevel = 'none' | 'tenant' | 'workspace' | 'project'

export interface DataScope {
  level: DataScopeLevel
  tenantId?: string
  workspaceId?: string
  projectId?: string
  version: number
}

/** 实体作用域元数据；level 由继承链推导，global 表示平台全局表。 */
export type EntityScopeLevel = 'global' | 'tenant' | 'workspace' | 'project'

export interface EntityScopeMetadata {
  level: EntityScopeLevel
  fields: { applicationId?: string; tenantId?: string; workspaceId?: string; projectId?: string }
  /** 全局表可写一句说明，方便启动期日志和代码审查；不影响级别判定。 */
  readonly globalReason?: string
}

/** 级别只看继承链，不看配置。 */
export function entityScopeOf(entity: EntityClass<object>): EntityScopeMetadata
```

`entityScopeOf()` 的判定表（**唯一依据**）：

| 实体继承自 | 级别 | 生成的字段映射 | 查询时加什么条件 |
| --- | --- | --- | --- |
| `ProjectEntity` | `project` | `tenantId/workspaceId/projectId` | 三个等值条件 |
| `WorkspaceEntity` | `workspace` | `tenantId/workspaceId` | 两个等值条件 |
| `TenantEntity` | `tenant` | `tenantId` | 一个等值条件 |
| `ApplicationScopedEntity` | `global` | `applicationId` | 只加应用条件 |
| `OwnedEntity` / `AuditableEntity` / `BaseEntity` | `global` | 无 | 不加数据域条件；`OwnedEntity` 另按 owner 规则 |

实现细节：按 `ProjectEntity → WorkspaceEntity → TenantEntity` 的顺序判断（因为
`ProjectEntity extends WorkspaceEntity extends TenantEntity`），先命中细的，再命中粗的；
不要反过来，否则项目表会被误判成租户表。

几条硬规则：

- **不允许用实体静态属性、配置文件或接口声明改写级别。** 继承关系是唯一事实源；
  如果级别不对，改继承或改表，不要加开关。
- `level != global` 但实体缺对应属性 → 启动失败。
- `level == global` 但实体仍有 `tenantId/workspaceId/projectId` 列 → **不自动加条件，也不报错**。
  这类表是合法的：租户目录（`ptl_tenant`）、成员关系（`ptl_membership`）、IAM 绑定
  （`role_binding`）、审计日志（`operation_log`）都需要跨租户查，它们的 `tenantId`
  是业务字段，不是“当前查询必须过滤的边界”。启动期把它们列进清单提醒审查，但不阻断启动。
- 如果一张业务表其实是租户数据、却继承了全局基类，这是建模问题：登记到数据域清单，
  按“改继承/拆表/显式过滤”处理，不能靠启动报错或配置开关临时糊过去。
- 显式给 `global` 实体传 `scopeFields` 映射（试图给全局表加过滤）→ 报错，避免把不该加
  的条件硬加上去。
- “同一张表既有全局行、又有租户行”的混合场景（例如个人订单 + 团队订单）需要单独建模，
  不能靠继承关系猜。
- 仓库构造时再校验一次（防止热加载/测试里绕过），失败抛 `ENTITY_SCOPE_MISMATCH`。
- 条件只按 `metadata.fields` 生成；字段没声明就不拼 SQL，避免“给没有 `tenant_id`
  的表加条件”导致数据库报错。

注意两个 `level` 不是一回事：

- `DataScope.level = 'none'` 是“用户还没选团队”，是请求状态；
- `EntityScopeMetadata.level = 'global'` 是“这张表本来就没有租户”，是业务属性。

全局表配 `none` 是合法的；租户表配 `none` 必须报错。判断依据是实体元数据，不是接口声明。

为什么不直接复用 `Scope`：

- `Scope` 是“授权作用域”，有 `system/platform`，是给 IAM 用的；
- `DataScope` 是“当前数据域”，只有 `none/tenant/workspace/project`，是给业务查数据用的；
- 两者分开后，Portal 没选团队时就是 `none`，不会和 Admin 的 `system` 混在一起。

`RequestContext` 增加：

```ts
export interface RequestContext {
  // ...原有字段...
  /** 已验证的当前数据域；没选就是 level='none'。 */
  readonly dataScope: DataScope
}
```

Portal 请求通过 Handler 后，框架把 `context.scope` 设为对应的 `tenant/workspace/project`，
供 IAM 和页面权限使用；`dataScope` 给业务和仓库使用。进入 Handler 之前，Portal 的
`context.scope` 是 `none`，不是 `system`。

**Portal 没选数据域时，不能退回 `system`。** 现在 `parseScopeSelector` 在没有 cookie 时
返回 `{ type: 'system' }`，而 Portal 的 scope policy 又拒绝 `system`，导致“没选团队”
和“系统级”在代码里长得一样。设计上给 `Scope` 增加一个显式的空值：

```ts
export type Scope =
  | { type: 'none' }          // 新增：登录了，但还没选数据域
  | { type: 'system' }
  | { type: 'platform' }
  | { type: 'tenant'; tenantId: string }
  | { type: 'workspace'; tenantId: string; workspaceId: string }
  | { type: 'project'; tenantId: string; workspaceId: string; projectId: string }

/** 路由 access 声明只允许真实的授权作用域，不允许 none。 */
export type ScopeType = Exclude<Scope['type'], 'none'>
```

对应改动：`scopeKey()` 返回 `'none'`；`scopeContains()` 对 `none` 一律返回 false；
IAM 的 `mandatoryPredicate()` 遇到 `none` 直接拒绝；Portal 的 `scopePolicy` 不允许
`none` 通过 `resource` 路由。这样“没选团队”会得到明确的 403/`DATA_SCOPE_REQUIRED`，
而不是悄悄按系统级查询。

`Scope` 里的 `none` 只用于请求上下文内部，**不允许**出现在路由 `access` 声明、客户端
selector 或数据库记录中；它只是一个“还没选”的占位状态。

### 5.4 单独的归属校验 Handler

新增 `ScopeAccessHandler`，放在 `@comlino/service/security`，由 console 提供数据查询端口：

```ts
/** 查归属的端口，由 console 实现。 */
export interface ScopeOwnershipPort {
  findTenant(tenantId: string): Promise<{ status: string } | undefined>
  findMembership(userId: string, tenantId: string): Promise<{ id: string; status: string } | undefined>
  findWorkspace(tenantId: string, workspaceId: string): Promise<{ status: string } | undefined>
  findProject(tenantId: string, workspaceId: string, projectId: string): Promise<{ status: string } | undefined>
  /** 可选：工作空间/项目成员校验。 */
  findWorkspaceMembership?(userId: string, tenantId: string, workspaceId: string): Promise<{ id: string } | undefined>
  findProjectMembership?(userId: string, tenantId: string, workspaceId: string, projectId: string): Promise<{ id: string } | undefined>
}

export interface ScopeVerifyInput {
  principal: Principal
  requested: { tenantId?: string; workspaceId?: string; projectId?: string }
  required: 'tenant' | 'workspace' | 'project'
}

export class ScopeAccessHandler {
  constructor(private readonly ownership: ScopeOwnershipPort) {}

  async verify(input: ScopeVerifyInput): Promise<VerifiedDataScope> {
    // 1. 参数完整性：要 workspace 就必须有 tenant+workspace，依此类推
    // 2. 租户存在且 ACTIVE
    // 3. 用户是该租户 ACTIVE 成员
    // 4. workspace 存在、属于该租户、ACTIVE
    // 5. project 存在、属于该 workspace、ACTIVE
    // 6. 可选：workspace/project 成员
    // 7. 返回带防伪标记的 VerifiedDataScope
  }
}
```

注意：`required` 只表示“这个接口最低要哪一级”。只要 `requested` 里带了
`workspaceId` 或 `projectId`，就要一路校验到底，不能因为接口只要求 `tenant` 就跳过
工作空间/项目校验。返回值的 `level` 由 `requested` 的实际层级决定，不能拿 `required`
充数。

`VerifiedDataScope` 是 `DataScope` 加一个私有 symbol 标记：

```ts
const VERIFIED = Symbol('comlino.verifiedDataScope')

export interface VerifiedDataScope extends DataScope {
  readonly [VERIFIED]: true
  readonly level: Exclude<DataScopeLevel, 'none'>
}

export function isVerifiedDataScope(value: unknown): value is VerifiedDataScope
```

**为什么需要防伪标记**：业务代码不能自己 `{ level: 'tenant', tenantId: 't2' }` 就当成
“已验证”。只有 Handler 能签发这个对象。

**失败返回什么**：

| 情况 | 返回 | 原因 |
| --- | --- | --- |
| 没登录 / session 失效 | 401 | 需要重新登录 |
| 没选数据域，但接口要求 | 403 `DATA_SCOPE_REQUIRED` | 前端先调用切换接口 |
| 租户不存在 / 不是成员 / 空间不属于租户 | 404 | 不泄露“存在但没权限” |
| 租户/空间/项目已停用 | 403 `DATA_SCOPE_DISABLED` | 状态问题，不是归属问题 |
| 数据域比 session 上限更宽 | 403 `SCOPE_CEILING` | 防止提权 |

**放在哪一步**：

```
authenticate
  → 解析 session 数据域（5.3）
  → ScopeAccessHandler.verify（5.4）
  → AccessGuard.guard（资源码）
  → schema 校验
  → handler
```

这样 `resource` 路由和 `authenticated` 路由都先过归属校验，IAM 的资源码检查只回答
“能不能调这个接口”，不再兼职“这个团队是不是你的”。

Handler 通过后，框架把 `context.dataScope` 设为校验结果；Portal 再据此把 `context.scope`
设为对应的 `tenant/workspace/project`，IAM 和页面权限继续用 `scope`。两步的顺序不能反：
**先验证，再授权**，否则 IAM 仍然是在用 cookie 里没验证过的值。

**哪些路由必须声明**：

- 访问租户/空间/项目数据的 Portal 业务路由，必须声明对应的 `dataScope.require`；
- 只访问全局数据的路由（产品目录、公开模板）可以不声明；如果希望代码审查一眼看出来，
  也可以显式声明 `dataScope: { require: 'none', reason: '平台目录，刻意跨租户' }`；
- 只有“登录/登出/切换数据域/我的团队列表”这类**自发现**路由可以完全不声明；
- 没声明又访问租户数据，由 CLI 检查（SCOPE005）报错，避免新接口漏掉。

声明示例：

```ts
// 租户级：下单（查全局产品 + 写租户订单）
api.register({
  id: 'cp.order.create',
  method: 'POST',
  path: '/api/cp/orders',
  access: { type: 'resource', resource: 'cp.order:create', scope: 'tenant' },
  dataScope: { require: 'tenant' },
  handler: async (request) => {
    const products = globalProducts.find(...)          // 全局表，不加租户条件
    const orders = db.repository(OrderEntity, request.dataScope) // 租户表，自动加条件
    return orders.create(...)
  }
})

// 全局级：公开产品目录（声明 reason，方便审查）
api.register({
  id: 'cp.product.catalog',
  method: 'GET',
  path: '/api/cp/products',
  access: { type: 'authenticated' },
  dataScope: { require: 'none', reason: '平台目录，所有登录用户可见' },
  handler: async () => db.globalRepository(ProductEntity).find({ status: 'ACTIVE' })
})
```

**性能**：

- 每次请求默认查 2-3 次（租户、成员、空间/项目）；这些表都有索引，可接受。
- 如果压力大，可加 30 秒缓存，key 是 `(userId, tenantId, workspaceId, projectId)`；
  成员变更时调用现有 `onAuthorizationChanged` 清缓存。
- 不建议长期缓存，避免“刚被移出团队还能访问”。

**常见越权场景与拦截点**：

| 攻击方式 | 会被什么挡住 |
| --- | --- |
| 手改 `comlino_tenant` cookie | 服务端只认 session，cookie 被忽略并回写 |
| URL 加 `?tenantId=别人的团队` | 参数被忽略 |
| 伪造 `x-comlino-scope` header | 浏览器请求不是 service 身份，header 不生效 |
| 猜别人的 `orderId` 查详情 | `DataRepository` 自动加租户条件，查不到返回 404 |
| 创建订单时 body 带 `tenantId` | 归属字段被拒绝，返回 `SCOPE_FIELD_FORBIDDEN` |
| 调用切换接口切到非成员团队 | `ScopeAccessHandler` 返回 404，session 不变 |
| 旧 session 没数据域，伪造 cookie 兜底 | Handler 仍会查成员关系，查不到就拒绝 |
| 业务直接 `db.em()` 绕过 | P2 收口：业务拿不到 `em`，只能走仓库 |
| 后台任务跨租户 | 只能走 `runAsSystem(reason)`，且写审计 |

### 5.5 切换 Handler

把现在的 `switch-scope.endpoint.ts` 拆成 endpoint + handler：

```
packages/portal/src/identity/
  endpoint/switch-scope.endpoint.ts     # 只注册路由，解析 body
  handler/switch-scope.handler.ts       # 校验 + 改 session + 返回 cookie
```

Handler 逻辑：

```ts
class SwitchScopeHandler {
  constructor(
    private readonly access: ScopeAccessHandler,
    private readonly sessions: SessionRepository,
    private readonly audit: AuditPort,
    private readonly clock: Clock
  ) {}

  async switch(input: {
    principal: Principal
    sessionId: string
    target: { tenantId: string; workspaceId?: string; projectId?: string }
  }): Promise<{ scope: DataScope; cookies: string[] }> {
    // 目标越细，要求越高：带 projectId 就要求 project，带 workspaceId 就要求 workspace
    const required = input.target.projectId
      ? 'project'
      : input.target.workspaceId
        ? 'workspace'
        : 'tenant'

    // 1. 先校验归属，失败直接返回，不写任何东西
    const scope = await this.access.verify({
      principal: input.principal,
      requested: input.target,
      required
    })

    // 2. 事务内更新 session；版本号 +1
    await this.sessions.updateScope(input.sessionId, scope)

    // 3. 审计
    await this.audit.record({ action: 'SCOPE_SELECTED', ... })

    // 4. 生成 3 个 cookie（与 session 一致）
    return { scope, cookies: scopeCookies(scope) }
  }
}
```

关键点：

- **先校验、后写库**：校验失败不会留下半套状态；
- **session 与 cookie 同源**：cookie 的值直接从刚写入的 scope 生成，不从请求参数回显；
- **幂等**：目标数据域和当前一致时，不 +1 版本，直接返回当前值；
- **CSRF**：切换是写操作，沿用现有 cookie 会话的 CSRF 校验；
- **取消旧逻辑**：不再由 endpoint 直接查 `WorkspaceEntity` / `ProjectEntity`，
  统一走 `ScopeAccessHandler`，避免两套校验规则漂移。

### 5.6 数据访问：`DataRepository`（按实体级别决定行为）

新增统一入口，替代“业务自己选仓库”：

```ts
// 租户表：自动加 tenant_id
const orders = db.repository(OrderEntity, request.dataScope)
const list = await orders.find({ status: 'PAID' })
const order = await orders.create({ productId, amount }) // 自动填 tenant_id

// 全局表：不加租户条件；实体必须继承自全局基类（不继承 Tenant/Workspace/Project）
const products = db.globalRepository(ProductEntity)
const catalog = await products.find({ status: 'ACTIVE' })

// 空间表：要求 dataScope 至少到 workspace
const profiles = db.repository(SpaceProfileEntity, request.dataScope)

// 项目表：要求 dataScope 必须到 project
const docs = db.repository(ProjectDocEntity, request.dataScope)
```

它和“全局一个开关”的区别：

| 实体声明的级别 | `dataScope.level='none'` | `tenant` | `workspace` | `project` |
| --- | --- | --- | --- | --- |
| `global` | ✅ 不加条件 | ✅ 不加条件 | ✅ 不加条件 | ✅ 不加条件 |
| `tenant` | ❌ 报错 `DATA_SCOPE_REQUIRED` | ✅ 加 tenant | ✅ 加 tenant | ✅ 加 tenant |
| `workspace` | ❌ 报错 | ❌ 报错 `DATA_SCOPE_TOO_SHALLOW` | ✅ 加 tenant+workspace | ✅ 加 tenant+workspace |
| `project` | ❌ 报错 | ❌ 报错 | ❌ 报错 | ✅ 加三个条件 |

**为什么必须看继承关系，而不是看接口或配置：**

- 给全局表加 `tenant_id = ?` → 数据库报 `Unknown column 'tenant_id'`，接口 500；
- 给租户表加 `workspace_id = ?` → 同样 `Unknown column`；
- 给租户表漏加 `tenant_id` → 直接查了全表，越权；
- 同一张表被两个接口用不同配置 → 一个报错、一个越权。

所以条件只能由实体继承关系决定：**表里有什么字段，就加什么条件；没有的字段绝不拼。**
接口声明只负责“进来前先要求用户选到足够细的数据域”，不参与生成 SQL。

规则：

1. 仓库构造时读取 `entityScopeOf(entity)`，级别由**实体继承关系**决定，不由接口声明或配置决定；
2. 路由的 `dataScope.require` 只用于“进来前先校验用户选没选、有没有归属”，**不参与生成
   WHERE**；SQL 条件只由实体继承关系决定；
3. `global` 实体只能通过 `globalRepository()` 访问，避免“忘了加字段”混进全局；
4. 非全局实体的 `db.repository()` 会检查 `isVerifiedDataScope(dataScope)`，业务自己拼的
   `{ level: 'tenant', tenantId: 't2' }` 过不了防伪检查；
5. 当前 `dataScope.level` 比实体要求浅 → 直接抛错，不返回全表；
6. 实体字段名默认 `tenantId/workspaceId/projectId`；历史表可用静态字段映射（只改列名，不改级别）；
7. **只加实体实际拥有的字段**：全局实体没有 `tenant_id` 就不拼这个条件，避免数据库报
   “Unknown column”；
8. **只加一次**：IAM 不再生成数据域条件，仓库也不重复拼；同一个查询里不会出现两份
   `tenant_id = ?`；
9. 应用边界单独处理：实体有 `applicationId`（`ApplicationScopedEntity`）时自动加应用条件，
   没有该字段就不加；它不是租户条件，不会被 `dataScope` 影响；
10. 所有查询 AND 数据域条件，业务传入的 where 只能继续收窄；
11. `update` / `delete` 先按数据域 + 主键查，查不到返回 404；
12. `nativeUpdate` / `nativeDelete` 不暴露给业务，只在仓库内部用；
13. 不暴露 `em`。

**行过滤从 IAM 移到仓库。** 现在 IAM 的 `mandatoryPredicate()` 固定生成
`tenantId/workspaceId/projectId`（`iam.service.ts:140-165`），这会把没有租户字段的全局表
也套上租户条件。设计调整：

- IAM 只回答“这个用户能不能调这个资源码”，`rowPredicate` 只保留 grant 自带的行规则；
- 租户/空间/项目行过滤由 `DataRepository` 按实体元数据 + 已验证 `dataScope` 生成；
- 这样，同一个请求里查全局产品表和租户订单表，各按各的级别处理，不会互相打架。

**现有仓库的 `scopeFields` 不再手写。** 现在 `TenantRepository` / `WorkspaceRepository`
各自声明字段映射，容易和实体继承关系漂移。改动后：

- 仓库构造时统一从 `entityScopeOf()` 取字段；
- 业务仍可传 `scopeFields` 兼容历史表名，但只允许“映射字段名”，不允许改级别；
- 显式映射与实体元数据冲突（比如实体是全局却传了 `tenantId`）→ 启动失败；
- 不再出现“仓库声明了 tenant、实体没有 tenant 字段”这种运行期 SQL 报错。

现有 `BaseRepository` / `TenantRepository` 等保留，内部改成复用同一套逻辑，
避免“新仓库一套、旧仓库一套”。迁移期可以让旧仓库继续读 `context.scope`，
但新代码统一走 `DataRepository`。

### 5.7 系统 / 跨租户访问

后台任务、运营接口确实需要跨租户，必须显式：

```ts
await db.runAsSystem(
  { reason: '每日账单汇总', actor: systemPrincipal('billing-job') },
  async (system) => {
    const orders = system.repository(OrderEntity)
    // ...
  }
)
```

规则：

- `reason` 必填；
- 每次写操作记 `SCOPE_SYSTEM_ACCESS` 审计；
- HTTP 业务 handler 不能直接调用；只有 `service` / `internal` 路由、后台任务可以；
- `boundaryRepository(entity, {})` 这种写法从公开 API 移除，避免“忘了传边界”。

### 5.8 前端：切换后要重新取数

- 切换接口返回 `scopeVersion`；
- 前端拿到新版本后：
  1. 更新本地“当前团队”显示；
  2. 重新拉 `/api/sitemap` 和当前页面 DSL；
  3. 让页面 `dataSources` 重新请求；
- 框架在响应头返回 `x-comlino-scope-version`，前端可据此判断数据是否过期；
- 页面权限不变：页面能不能打开、接口能不能调、数据能不能看，仍然是三件事。

---

## 6. 代码接口草案

```ts
// @comlino/base/scope.ts
export type DataScopeLevel = 'none' | 'tenant' | 'workspace' | 'project'

export interface DataScope {
  level: DataScopeLevel
  tenantId?: string
  workspaceId?: string
  projectId?: string
  version: number
}

/** 实体作用域元数据；level 由继承链推导，global 表示平台全局表。 */
export type EntityScopeLevel = 'global' | 'tenant' | 'workspace' | 'project'

export interface EntityScopeMetadata {
  level: EntityScopeLevel
  fields: { applicationId?: string; tenantId?: string; workspaceId?: string; projectId?: string }
  /** 全局表可写说明，仅供日志/审查；不影响级别判定。 */
  globalReason?: string
}

export function entityScopeOf<T extends object>(entity: EntityClass<T>): EntityScopeMetadata

// @comlino/base/context.ts
export interface RequestContext {
  // ...
  readonly dataScope: DataScope
}

// @comlino/service/api/route-definition.ts
export type DataScopeRequirement = 'tenant' | 'workspace' | 'project'

export type DataScopeDeclaration =
  | {
      /** 这个接口至少需要多细的数据域。 */
      require: DataScopeRequirement
      /** 是否额外校验工作空间/项目成员，默认 false。 */
      workspaceMembership?: boolean
      projectMembership?: boolean
    }
  | {
      /** 明确声明“只访问全局数据”，必须写理由。 */
      require: 'none'
      reason: string
    }

export interface RouteDefinition {
  // ...
  dataScope?: DataScopeDeclaration
}

// @comlino/service/security/scope-access-handler.ts
export class ScopeAccessHandler {
  verify(input: ScopeVerifyInput): Promise<VerifiedDataScope>
}

// @comlino/core/database/service.ts
export class DatabaseService {
  /** 按实体继承关系自动处理数据域。 */
  repository<T extends object>(
    entity: EntityClass<T>,
    dataScope: DataScope,
    options?: DataRepositoryOptions<T>
  ): DataRepository<T>

  /** 只允许全局实体；状态/范围由实体元数据校验。 */
  globalRepository<T extends object>(
    entity: EntityClass<T>,
    options?: DataRepositoryOptions<T>
  ): DataRepository<T>

  /** 显式跨租户/系统访问；必须写 reason 并落审计。 */
  runAsSystem<T>(
    input: { reason: string; actor: Principal },
    fn: (system: SystemScope) => Promise<T>
  ): Promise<T>
}

// 路由 handler 里（db 通过组件装配注入，不是从 request 上拿）
handler: async (request) => {
  const orders = db.repository(OrderEntity, request.dataScope)
  return orders.find({ status: 'PAID' })
}
```

---

## 7. 现有代码要改哪些

### 7.0 破坏性变更先说明

这次不是纯增量，下面几处会破坏现有调用：

| 变更 | 影响 | 处理 |
| --- | --- | --- |
| `RequestContext.dataScope` 变为必填 | 所有 `createRequestContext()` 调用点和测试 | 提供默认 `{ level: 'none', version: 0 }`，编译期提示 |
| `Scope` 增加 `{ type: 'none' }` | 所有 `switch (scope.type)` 的地方要补分支 | TypeScript 穷尽检查会报错，逐个补 |
| `boundaryRepository(entity, {})` 不再允许 | 业务里大量无边界查询 | codemod 到 `db.repository` 或 `systemRepository` |
| `RouteRequest.dataScope` 新增 | handler 可直接用 | 增量，不破坏 |
| `AuthProvider.authenticateIdentity` 新增 | 只有 console 实现，测试的 mock 可不实现 | 可选方法，不破坏 |

版本策略：`Scope` 增加 `none`、`dataScope` 必填属于框架公共契约变更，建议放在
`0.3.0`，并在 README / 技能规范里同步。

### P0：先堵漏洞（已完成）

| 文件 | 改动 |
| --- | --- |
| `packages/service/src/context/request-context.ts` | 删除 `query` 回退（`DataScope` 解析属于 P1，尚未实现） |
| `packages/service/src/http/http-server.ts` | 不再把 query 传给 `parseScopeSelector` |
| `packages/core/src/database/repository.ts` | `BoundaryRepository.create` 校验归属；层级不足抛错 |
| `packages/service/test/http.test.ts` | 改掉“query 只读生效”的测试，补 cookie 优先用例 |
| `packages/core/test/database.test.ts` | 增加“跨租户创建被拒绝”“tenant scope 创建 workspace 行被拒绝”用例 |

状态：已完成并通过 `pnpm typecheck`、`packages/core/test`、`packages/service/test`、
`packages/console/test/scope-cookie-e2e.test.ts`。

P0 不改变公开接口，先让最危险的两个洞（URL 改作用域、跨租户写入）消失。

### P1：session 存数据域 + 独立 Handler（核心已落地）

已落地：`ptl_session` / `adm_session` 新增字段和迁移、`authenticateIdentity`、`ScopeAccessHandler`、
`switchScope` handler（校验 → 写 session → 写 cookie）、`RouteDefinition.dataScope` 与
注册期校验、`RequestContext.dataScope`、Portal 未选时 `scope = none`、登录唯一团队默认选、
Portal 业务端点声明 `dataScope`、响应头 `x-comlino-scope-version`、前端
`comlino:scope-changed` 事件、`SCOPE_SELECTED` / `SCOPE_DENIED` 审计、
`workspaceMembership` / `projectMembership` 可选校验、普通请求 cookie 自动回写、旧 session 兜底
验证后回写 session、header 作用域策略开关（`security.scopeHeaders: 'any' | 'service-only'`，
默认 `any` 兼容，部署可收紧为 `service-only`）。

| 文件 | 改动 |
| --- | --- |
| `packages/console/src/identity/domain/entity/session.entity.ts` | 加 `tenantId/workspaceId/projectId/scopeVersion` |
| `packages/portal/src/identity/domain/entity/portal-session.entity.ts` | 迁移 `ptl_session` |
| `packages/admin/src/identity/domain/entity/admin-session.entity.ts` | 迁移 `adm_session` |
| `packages/console/src/identity/service/identity.service.ts` | 实现 `authenticateIdentity`；登录/切换更新 session；登录返回 `dataScope` |
| `packages/service/src/security/access-guard.ts` | 支持 `AuthenticatedIdentity` |
| `packages/service/src/security/scope-access-handler.ts` | 新增归属校验 Handler |
| `packages/service/src/context/request-context.ts` | `createRequestContext` 接收 `dataScope`；Portal 未选时 `scope = none` |
| `packages/base/src/scope.ts` | `Scope` 增加 `none`；`ScopeType` 排除 `none`；`scopeContains` 对 `none` 返回 false |
| `packages/console/src/iam/service/iam.service.ts` | 拒绝 `none`；`mandatoryPredicate` 不再生成 tenant/workspace/project 条件（改由仓库负责） |
| `packages/console/src/tenant/...`、`workspace/...`、`project/...` | 实现 `ScopeOwnershipPort` |
| `packages/portal/src/identity/endpoint/switch-scope.endpoint.ts` | 拆出 handler，统一走校验 |
| `migrations/{sqlite,mysql,postgresql}` | session 表加字段 |
| `packages/console/test/scope-cookie-e2e.test.ts` | 改成“session 为准 + cookie 镜像” |

这一步完成后，浏览器请求的数据域就不可伪造了。

### P2：统一数据访问 + 收口（核心已落地）

已落地：`entityScopeOf()`（只看继承链）、`DataRepository`、`DatabaseService.repository()` /
`globalRepository()` / `runAsSystem()`、启动期实体作用域目录校验、IAM 移除硬编码
tenant/workspace/project 行谓词、`db.em()`/`db.raw` 标记 deprecated、现有
`BaseRepository`/`TenantRepository`/`WorkspaceRepository`/`ProjectRepository` 从实体继承
推导 scope 字段、`runAsSystem` 审计监听、CLI SCOPE001/002/004/006 检查。

尚未落地：`db.em()` / `db.raw` 完全内部化（仍为兼容保留；业务/Console 代码已无直接使用，
仅 CLI 数据库工具与 core 数据库内部使用）、业务包迁移（属于应用侧）、ORM 全局过滤器与
PostgreSQL RLS（可选加固，刻意未做以免过度实现）。Console 的请求级仓库已迁到
`DataRepository`（workspace / workspace-member / project）；`SettingRepository` 与全局/系统
服务（身份、IAM、审计、租户等）继续使用显式边界仓库，不属于请求级数据域仓库。

| 文件 | 改动 |
| --- | --- |
| `packages/core/src/database/data-repository.ts` | 新增 `DataRepository`：按继承级别过滤、写归属服务端填 |
| `packages/core/src/database/entity-scope.ts` | 新增 `entityScopeOf()` 与启动目录校验 |
| `packages/core/src/database/service.ts` | `repository` / `globalRepository` / `runAsSystem` |
| `packages/core/src/database/component.ts` | 启动期校验实体作用域目录 |
| `packages/console/src/iam/service/iam.service.ts` | 移除数据域行谓词，只保留授权判定 |
| `packages/service/src/api/api-registry.ts` | 校验 `dataScope` 与 `access` 组合 |
| `packages/cli/src/project/commands.ts` | 新增 SCOPE001（空边界仓库）/ SCOPE002（裸 EM）/ SCOPE004（读 cookie）/ SCOPE005（scoped 写端点缺 dataScope）/ SCOPE006（端点调用 runAsSystem）检查 |
| 业务包 | 逐个把 `boundaryRepository(..., {})` 换成 `db.repository`（应用侧待做） |

### P3：可观测与可选加固

- 审计事件：`SCOPE_SELECTED`、`SCOPE_DENIED`、`SCOPE_STALE`、`SCOPE_SYSTEM_ACCESS`；
- 指标：按数据域层级的请求量、拒绝量；
- PostgreSQL RLS 作为第三道防线（可选，不替代应用层）。

---

## 8. 验证清单

### 8.1 自动化测试

| 场景 | 期望 |
| --- | --- |
| `GET /api/x?tenantId=t2` | 忽略 `t2`，使用 session 里的 `t1` |
| `POST /api/x?tenantId=t2` | 同上 |
| session 是 `t1`，cookie 被改成 `t2` | 按 `t1` 返回，并回写 cookie |
| 用户不属于 `t2`，session 被改成 `t2`（模拟攻击） | 404，handler 不执行 |
| 用户不属于 `t2`，调用切换接口 | 404，session 不变，cookie 不变 |
| 切换成功 | session 三字段更新、版本 +1、3 个 `Set-Cookie` |
| 创建订单 body 带 `tenantId` | 400/409，不写库 |
| 工作空间级表，当前只选到租户 | 400/403，不返回全部数据 |
| 全局产品表 + 租户订单表在同一个接口里查询 | 产品返回全部；订单只返回当前租户 |
| 没有租户字段的全局表，走 `resource` 路由 | 不被 IAM 硬塞 `tenantId` 条件 |
| 全局实体在 tenant 请求下查询 | 不加条件，不报“Unknown column” |
| 租户实体在 `none` 请求下查询 | 抛 `DATA_SCOPE_REQUIRED`，不查全表 |
| 空间实体在 tenant 请求下查询 | 抛 `DATA_SCOPE_TOO_SHALLOW` |
| 实体是全局却显式传 `tenantId` 映射 | 启动失败 `ENTITY_SCOPE_MISMATCH` |
| 全局实体自带 `tenantId` 列（如 `ptl_membership`） | 不加条件、不报错，只列入启动清单提醒审查 |
| 实体有 `team_id` 自定义列名 | 按映射加条件，SQL 正确 |
| 全局会话（level=none）访问全局目录 | 200 |
| 全局会话（level=none）访问租户订单 | 403 `DATA_SCOPE_REQUIRED` |
| 两个租户各一条订单，分别查询 | 各只看到自己的 |
| `runAsSystem` 不带 reason | 构造失败 |
| `runAsSystem` 成功 | 有审计记录 |

### 8.2 手工验收

1. 登录张三（属于团队 A、B）；
2. 切到 A，打开订单页，确认只有 A 的数据；
3. 用浏览器开发者工具把 `comlino_tenant` 改成 B，刷新；
   - 页面仍显示 A（session 为准）；
   - 响应头把 cookie 改回 A；
4. 调用 `/api/auth/scope` 切到 B，确认页面重新拉数；
5. 用 curl 带 `?tenantId=B` 调订单接口，确认返回 A 的数据（参数被忽略）；
6. 用另一个账号（只属于 A）尝试切到 B，确认 404。

### 8.3 命令

```bash
pnpm typecheck
pnpm vitest run packages/core/test
pnpm vitest run packages/service/test
pnpm vitest run packages/console/test
pnpm build
pnpm lint:arch
pnpm schema:test
```

---

## 9. 需要拍板的问题

| 编号 | 问题 | 建议 |
| --- | --- | --- |
| D1 | 工作空间/项目是否也要“成员”概念，还是只按租户成员 + 数据域隔离？ | 先按“租户成员即可访问租户内空间/项目”，在文档里写清；若产品要求空间级隔离，打开 `workspaceMembership` |
| D2 | 登录时默认选哪个团队？ | 只有一个团队就默认选；多个团队不选，前端弹选择 |
| D3 | 旧 session 没有数据域怎么办？ | 迁移期用 cookie 兜底一次，校验通过后回写 session；一个版本后删除兜底 |
| D4 | header 作用域是否只给服务身份？ | 是；浏览器只认 session |
| D5 | 是否保留 `comlino_tenant` 等 cookie？ | 保留，作为前端显示和过渡兜底；服务端不以它为准 |
| D6 | 是否本期做 PostgreSQL RLS？ | 不做，先保证应用层；RLS 作为后续加固 |
| D7 | 管理员跨租户怎么查？ | 走 `runAsSystem(reason)` 或 Admin 的 `system` 作用域，必须审计 |
| D8 | 哪些业务是全局、哪些是租户、哪些是空间/项目？ | 先列一张“业务数据域清单”，逐表标注；没有工作空间/项目的业务不要硬造层级 |
| D9 | 全局表的判定标准是什么？ | 只有“所有租户看到同一份数据”才算全局；只是“暂时没写 tenant_id”不算 |

---

## 附录 A：现状证据

| 主题 | 文件:行 |
| --- | --- |
| `Scope` 类型 | `packages/base/src/scope.ts:8-13` |
| 实体基类（tenant/workspace/project） | `packages/core/src/database/entity.ts:67-89` |
| cookie → scope 解析 | `packages/service/src/context/request-context.ts:97-134` |
| query 回退只对 GET/HEAD | `packages/service/src/http/http-server.ts:427-438` |
| `authenticated` 不校验作用域 | `packages/service/src/security/access-guard.ts:204-206` |
| 只有 resource 路由做成员校验 | `packages/console/src/iam/service/iam.service.ts:598-606` |
| IAM 行谓词固定 tenantId | `packages/console/src/iam/service/iam.service.ts:140-165` |
| session 表没有数据域 | `packages/console/src/identity/domain/entity/session.entity.ts:13-43` |
| 登录只返回 scope 上限 | `packages/console/src/identity/service/identity.service.ts:76-89, 226-232` |
| 切换只写 cookie | `packages/portal/src/identity/endpoint/switch-scope.endpoint.ts:70-83` |
| `BoundaryRepository` 可空边界 | `packages/core/src/database/repository.ts:425-484` |
| 创建不校验归属 | `packages/core/src/database/repository.ts:519-526, 554-569` |
| 层级不足静默降级 | `packages/core/src/database/repository.ts:393-398` |
| 公开 `em/raw` | `packages/core/src/database/service.ts:43-50` |
| 页面 dataSources 过滤 | `packages/web/src/host/page-filter.ts:403-430` |

## 附录 B：和早期设计稿的差异

| 早期说法 | 修正结果 |
| --- | --- |
| “`?tenantId=` 可改写作用域” | 只对 `GET/HEAD`；写请求不读 query；本次全部禁用 |
| “读请求的 scope 一定是对的” | 只保证解析正确，不保证属于调用方；`authenticated` 路由无校验 |
| “`BaseRepository` 缺作用域直接 403” | 只有声明了 `scopeFields` 才成立；默认 `{}` 不过滤 |
| “资源码不回答能看哪些行” | 用 `DataScope` + `DataRepository` 把授权和行过滤拆开 |
| 未提到 session 表 | 新增：session 表是数据域的权威来源 |
| 未提到切换写 session | 新增：切换必须同时改 session 和 cookie |
| 未提到独立归属 Handler | 新增：`ScopeAccessHandler` 统一查归属，避免每个业务自己写 |
| 把所有业务都当成租户级 | 修正：按实体继承关系声明 global/tenant/workspace/project，全局表不强行加租户条件 |
| 全局表带 scope 列就报错 | 修正：不自动过滤、不报错；应用侧显式约束 |
