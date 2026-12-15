# 框架实体数据域清单（Framework Entity → Data Scope Inventory）

- 版本：v0.2（仅框架仓库）
- 日期：2026-12-14
- 配套设计：`docs/tenant-data-isolation-design.md`（v0.4）
- 范围：`comlino` 仓库的 `packages/console`、`packages/portal`、`packages/admin`、
  `packages/core`、`examples/*`
- 不在范围：业务应用工程（如 credit-pilot）。应用侧自己的实体按实际业务处理：
  **有继承的按继承约束，没有继承的 global 表由应用侧显式约束。**

> 这份清单回答一个问题：**查询这张框架表时，仓库要不要自动加数据域条件？**
> 答案只看实体继承关系，不看表里有没有 `tenant_id` 列。

---

## 0. 怎么读

| 列 | 含义 |
| --- | --- |
| 继承级别 | `TenantEntity` → tenant，`WorkspaceEntity` → workspace，`ProjectEntity` → project，其余（`BaseEntity` / `AuditableEntity` / `ApplicationScopedEntity` / `OwnedEntity`）→ global |
| 查询加条件 | 由继承级别决定，仓库不能自己改 |
| 建议 | 保持现状 / 改继承 / 显式过滤 |

三条规则：

1. **有继承就按继承做**：继承 `TenantEntity` 自动加 `tenant_id`，`WorkspaceEntity` 加
   `tenant_id + workspace_id`，`ProjectEntity` 加三个条件；没继承的是 global，不加。
2. **global 实体带 `tenant_id` 列不代表要自动过滤**。租户目录、成员关系、IAM 绑定、审计
   日志本来就要跨租户查，这是合法设计。
3. **global 表的一致性由应用侧负责**：框架提供 `globalRepository()`（不加数据域条件）
   和显式过滤能力；应用侧自己保证查询条件一致，框架不替它加多余的约束。

---

## 1. 总览

| 分类 | 典型表 | 框架行为 |
| --- | --- | --- |
| tenant（继承 `TenantEntity`） | `ptl_workspace`、`ptl_workspace_member` 的租户层 | 自动加 `tenant_id` |
| workspace（继承 `WorkspaceEntity`） | `ptl_project`、`ptl_workspace_member`、示例 `demo_workspace_note` | 自动加 `tenant_id + workspace_id` |
| project（继承 `ProjectEntity`） | 示例 `demo_project_task` | 自动加三个条件 |
| tenant（示例/业务扩展） | 示例 `profile_contact`、`profile_preference` | 自动加 `tenant_id` |
| 平台全局（无租户列） | `cm_setting`、`cm_dictionary`、`cm_permission_grant`、用户/会话/凭据/菜单 | 不加数据域条件 |
| global 但带 scope 列（有意设计） | `ptl_tenant`、`ptl_tenant_profile`、`ptl_invitation`、`ptl_membership`、`ptl_role`、`ptl_role_binding`、`ptl_operation_log` | 不加条件；由业务/IAM/审计显式过滤 |

---

## 2. 框架实体明细

### 2.1 租户、空间、项目

| 实体 | 表 | 基类 | 继承级别 | 已有列 | 建议 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `TenantRecord` | `ptl_tenant` | `ApplicationScopedEntity` | global | `tenantId`（主键）、`applicationId` | 保持 global | 租户目录要跨租户查；`tenantId` 是主键，不是查询边界；成员关系另行校验 |
| `TenantProfileEntity` | `ptl_tenant_profile` | `BaseEntity` | global | `tenantId`（唯一） | **待决定**：保持 global + 显式过滤，或改继承 `TenantEntity` | 租户资料，但租户选择页需要跨租户读取；改继承会新增审计列，需要迁移 |
| `InvitationEntity` | `ptl_invitation` | `BaseEntity` | global | `tenantId` | 保持 global + 显式过滤 | 邀请接受按 token 跨租户查；租户内列表显式带 `tenantId` |
| `MembershipEntity` | `ptl_membership` | `BaseEntity` | global | `tenantId`、`userId` | 保持 global + 显式过滤 | 登录/鉴权按 `(userId, tenantId)` 查；成员列表按租户过滤 |
| `WorkspaceEntity` | `ptl_workspace` | `TenantEntity` | tenant | `tenantId`、`workspaceId`（主键） | 保持 tenant | 列“当前租户下的空间”只需租户条件，不能加 workspace 条件 |
| `WorkspaceMemberEntity` | `ptl_workspace_member` | `WorkspaceEntity` | workspace | `tenantId`、`workspaceId` | 保持 workspace | 空间成员按当前空间查；跨空间查询走显式入口 |
| `ProjectEntity` | `ptl_project` | `WorkspaceEntity` | workspace | `tenantId`、`workspaceId`、`projectId`（主键） | 保持 workspace | 列“当前空间下的项目”只需租户+空间条件，不能加 project 条件 |

### 2.2 身份、会话、凭据、配置

| 实体 | 表 | 基类 | 继承级别 | 已有列 | 建议 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `PortalUserEntity` / `AdminUserEntity` | `ptl_user` / `adm_user` | `ApplicationScopedEntity` | global（应用级） | `applicationId` | 保持 global | 用户目录跨租户；按 membership 关联，不按租户过滤 |
| `PortalCredentialEntity` / `AdminCredentialEntity` | `ptl_credential` / `adm_credential` | `BaseEntity` | global | `applicationId` | 保持 global | 登录按 identifier 查，不能按租户过滤 |
| `PortalSessionEntity` / `AdminSessionEntity` | `ptl_session` / `adm_session` | `BaseEntity` | global | 本次将加 `tenantId/workspaceId/projectId/scopeVersion` | 保持 global | 会话按 `sessionHash` 查；新增字段是“当前数据域”，不是过滤条件 |
| `SettingEntity` | `cm_setting` | `BaseEntity` | global | `applicationId`、`scopeKey` | 保持 global | `scopeKey` 是配置作用域键，不是租户数据域 |
| `DictionaryEntity` | `cm_dictionary` | `BaseEntity` | global | `applicationId`、`scopeKey` | 保持 global | 全局字典 |
| `NavigationBase` 子类 | `ptl_navigation` / `adm_navigation` | `ApplicationScopedEntity` | global | `applicationId` | 保持 global | 菜单资源按应用配置 |

### 2.3 IAM 与审计

| 实体 | 表 | 基类 | 继承级别 | 已有列 | 建议 | 说明 |
| --- | --- | --- | --- | --- | --- | --- |
| `RoleBase` 子类 | `ptl_role` / `adm_role` | `ApplicationScopedEntity` | global | `tenantId`（admin 为 `''`）、`applicationId` | 保持 global + 显式过滤 | 角色可能是租户级，也可能是 Admin 全局；IAM 查询显式带 `tenantId` |
| `RoleBindingBase` 子类 | `ptl_role_binding` / `adm_role_binding` | `ApplicationScopedEntity` | global | `tenantId`、`workspaceId?`、`projectId?` | 保持 global | 不能按当前 scope 自动过滤，否则查不到父级绑定；由 IAM 做 `scopeContains` 判定 |
| `PermissionGrantEntity` | `cm_permission_grant` | `BaseEntity` | global | `applicationId` | 保持 global | 按 `roleId` 查，不按租户 |
| `LoginLogBase` 子类 | `ptl_login_log` / `adm_login_log` | `ApplicationScopedEntity` | global | `applicationId` | 保持 global | 登录时还没有数据域 |
| `OperationLogBase` 子类 | `ptl_operation_log` / `adm_operation_log` | `ApplicationScopedEntity` | global | `tenantId`（可空/`''`） | 保持 global + 显式过滤 | Admin 要跨租户查审计；Portal 写入填 `tenantId`，查询显式过滤 |

### 2.4 示例工程

| 实体 | 表 | 基类 | 继承级别 | 说明 |
| --- | --- | --- | --- | --- |
| `WorkspaceNoteEntity` | `demo_workspace_note` | `WorkspaceEntity` | workspace | 示例：空间笔记 |
| `ContactEntity` | `profile_contact` | `TenantEntity` | tenant | 示例：租户联系人 |
| `PreferenceEntity` | `profile_preference` | `TenantEntity` | tenant | 示例：租户偏好 |
| `ProjectTaskEntity` | `demo_project_task` | `ProjectEntity` | project | 示例：项目任务 |

> 示例工程展示了三种继承的标准用法，可作为应用侧新建实体时的参考。

---

## 3. 明确不加约束的表

以下表继承级别为 global，查询时**不要**自动加数据域条件，否则会出错或破坏功能：

- 身份/配置：`ptl_user`、`adm_user`、`ptl_credential`、`adm_credential`、`ptl_session`、
  `adm_session`、`ptl_navigation`、`adm_navigation`、`cm_setting`、`cm_dictionary`
- IAM：`cm_permission_grant`、`ptl_role`、`adm_role`、`ptl_role_binding`、`adm_role_binding`
- 审计：`ptl_login_log`、`adm_login_log`、`ptl_operation_log`、`adm_operation_log`
- 租户目录/关系：`ptl_tenant`、`ptl_membership`、`ptl_invitation`、`ptl_tenant_profile`
  （若决定改继承，则按 tenant 处理）

这些表由应用侧在查询时显式带条件（例如成员列表带 `tenantId`，审计列表带租户过滤）；
框架只保证“不额外加错条件”。

---

## 4. 待确认

| 编号 | 问题 | 建议 |
| --- | --- | --- |
| Q1 | `ptl_tenant_profile` 是否改继承 `TenantEntity`？ | 若所有读取都能从当前数据域取得租户，改继承最一致；否则保持 global + 显式过滤 |
| Q2 | `ptl_role` / `ptl_operation_log` 是否维持 global？ | 维持 global + 显式过滤（IAM/审计要跨租户） |
| Q3 | 是否把本清单做成启动期日志和 `comlino check` 清单？ | 是；启动时打印每张表的继承级别，global 表带列时只提示不报错 |
