# 09 身份、角色、资源、绑定、权限与 DataScope

## 统一模型
RBAC + Scoped RoleBinding + ResourcePolicy + DataPolicy + FieldPolicy。框架定义、持久化、管理 UI、计算和执行全部提供。扩展或模块声明资源、资源目录和领域数据归属、额外限制，不另建用户与角色系统。角色授权针对资源目录而非菜单。资源唯一键 `(applicationId,realm,resourceCode)`，编码稳定不依赖 URL；Admin/Portal 各自 issuer/audience/key/session/roles。默认拒绝、最小权限、禁止无 scope 自动 SYSTEM。

资源码承担授权身份；`resource-catalog.yaml` 承担目录展示（catalog → domain → module → resource，含国际化名称与 view/operation 分组）。目录声明不授予权限，未声明资源时不显示名称回退。内置 Admin/Portal 包与扩展制品均可提供该文件。

```mermaid
erDiagram
  PRINCIPAL ||--o{ ROLE_BINDING : assigned
  ROLE ||--o{ ROLE_BINDING : binds
  ROLE ||--o{ PERMISSION_GRANT : grants
  RESOURCE ||--o{ PERMISSION_GRANT : targets
  TENANT ||--o{ MEMBERSHIP : contains
  USER ||--o{ MEMBERSHIP : joins
  TENANT ||--o{ WORKSPACE : contains
  WORKSPACE ||--o{ PROJECT : contains
  PERMISSION_GRANT ||--o{ DATA_POLICY : restricts
```
逻辑 ER 不代表物理 FK。Portal 优先以 membership 绑定角色，不以 user 全局跨租户授权。角色绑定字段 subjectType/user|membership|organization|service, subjectId, roleId, scopeType, tenantId?, organizationId?, workspaceId?, projectId?, activeFrom/Until, status。授权记录 roleId/resourceKey/effect(ALLOW，若支持 DENY 则显式 deny 优先)/dataPolicyId/fieldPolicyId。角色属于应用和身份域，租户角色属于 tenant；绑定时校验角色与主体范围及授予者可委派权限，禁止角色管理者授予自身不拥有且不可委派的资源。

## 五个概念
Principal 是验证后的身份；Realm 是身份域；Scope 是本次访问所处位置；Ownership 是目标归属；DataScope 是在该范围内允许访问的行集合。组织不强制是 Workspace 父级；Tenant → Workspace → Project 可选；组织及组织树独立范围。系统、平台、租户、组织、空间、项目、个人资源是标准类型。作用域选择来自路径/header/会话，但不能信任客户端提交的身份、角色、租户关系。

```ts
// 公开类型草案
 type Scope = {type:'system'} | {type:'platform'}
 | {type:'tenant';tenantId:string}
 | {type:'organization';tenantId:string;organizationId:string}
 | {type:'workspace';tenantId:string;workspaceId:string}
 | {type:'project';tenantId:string;workspaceId:string;projectId:string};
```
所有上下文还绑定 applicationId/realm/principal/requestId/traceId/locale/timezone；`ExecutionContext` 增加 executionId、actor/delegation、deadline、AbortSignal。anonymous 仅公开入口；后台任务显式 service/system identity 及 scope，不继承不明确的请求身份。禁止把用户 scope 存全局 Cordis Context。

## 计算算法（强制）
1. 验证身份、issuer/aud/expiry/revocation、应用与 realm；验证 scope 的租户有效、membership active、空间和项目的父关系及可访问性。
2. 获取有效主体集合（会员、授权组织、服务身份），选择当前 app/realm 下有效且覆盖目标 scope 的角色绑定；父范围是否继承到子范围必须明确策略，默认不自动继承特殊权限。
3. 匹配 active resource 及作用域、扩展启用/feature entitlement；未声明或无 ALLOW 拒绝。若支持显式 DENY，优先拒绝。每条 grant 的数据策略跟随该 grant，不能把 A 操作的范围用于 B 操作。
4. 允许的行谓词为 `mandatoryBoundary AND resourceRule AND (grant1Rows OR grant2Rows ...)`，显式限制继续 AND；字段权限按行匹配的 grant 决定，不能将不同 grant 的行权和字段权任意组合。首版可采用保守字段交集（最严格限制优先）。没有 data policy 不是全库，使用资源默认最小范围；无法解析拒绝。
5. 返回不可由客户端构造的 AuthorizationContext（内部品牌/服务签发，含 resource, scope, actor, rowPredicate, fieldPolicy, policyVersion）。业务服务检查上下文资源匹配，不允许 list 决策复用于 delete。Repository 强制谓词。
6. 权限变更、角色撤销、租户停用、插件停用立即使相关决策缓存版本失效；短 TTL 仅优化。长连接和任务持续/每个操作重新校验，超时终止。无效或无法确定缓存版本 fail closed。

## DataScope 及字段控制
SELF（owner 或 creator 由资源策略明确，不混淆）、ORGANIZATION、ORGANIZATION_TREE、WORKSPACE、PROJECT、TENANT、CUSTOM（结构化 allowlist）、OPERATIONS。所有范围受 mandatory tenant/app boundary；自定义策略是结构化 AST，字段/运算符/最大复杂度验证，禁止任意 SQL。Repository 将 predicate 参数化转换为查询；search/vector/objects/cache 也要执行范围适配。报表外部数据源使用预定义查询/受限只读账户、语义数据集与参数约束，任意 SQL 无法可靠加 scope 时禁止该功能，不依赖事后过滤。字段策略 `omit/mask/read`，SECRET 始终 omit；写字段白名单独立。统计/count/export/batch/search 均与 list 同范围；批量不允许部分越权操作。越权对象可统一 404 防探测，资源授权失败 403。

## 运营访问
Admin 不天然拥有 Tenant 权限。运营专用资源（如 `admin.tenant:read`）+明确允许的 tenant selector + DataPolicy，运营查询经 Console 共享领域服务，使用 Admin 的受限 DB 账号，不调用 Portal HTTP。对敏感支持访问额外 SupportAccess {operatorId,tenantId,scope,allowedResources,reason,expiresAt,status,approvalRef?}，审批由具体应用风险决定，不是租户注册审批。所有跨租户操作审计 actor 与 target tenant；不把 Admin token 当作 Portal token。业务扩展提供 admin/portal 两个入口，共享领域核心。

## 资源同步与管理
启动前从 API/页面/任务操作声明收集，重复/冲突失败；同步持久目录按部署 revision，滚动期间不因单节点缺资源就停用全局资源，只有部署计划确认移除时 inactive。角色授权保留但 inactive 不生效；新增资源默认无授权，owner 初始 grant 仅明确策略。公共页面提供资源树只读、角色基本信息/资源权限/数据范围/成员绑定、授权变更审计；菜单管理不修改权限定义。资源权限显示采用 locale key。

## 典型测试
跨 tenant、同 tenant 不同 workspace、跨 project、角色过期/删除、scope header 篡改、组织树错误、用户绑定 vs membership、越权 ID/批量/统计/导出、缓存撤销、grant 行字段合并、admin token portal、未声明路由、插件停用、后台任务越权、跨插件 Service 调用、报表 SQL/检索过滤。测试拒绝结果及无副作用，不仅检查按钮隐藏。
