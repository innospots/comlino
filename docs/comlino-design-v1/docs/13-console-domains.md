# 13 Console 公共企业领域与数据模型

Console 包含公共业务核心、管理 API、领域服务，按领域目录组织，不新增 Domains 层。每个领域是一个或多个 Cordis Component；默认 Console preset 装配身份、IAM、资源、菜单、字典、设置、审计；多租户 preset 进一步装配 tenant/membership 等。身份、角色、菜单两端复用实现但记录隔离。

## 功能与 API 基线
|领域|功能|相对 API（/api 前缀）|主要表|
|---|---|---|---|
|identity|认证、密码、token/session、撤销、API key；SSO/MFA 可选|/auth/login, /auth/logout, /auth/me, /auth/sessions|adm_/ptl_credential, session, user|
|iam|用户、角色、grant、角色绑定、data policy|/iam/users, /iam/roles, /iam/roles/:id/grants, /iam/roles/:id/bindings|adm_/ptl_user, role, permission_grant, role_binding; cm_data_policy|
|resource|自动发现、树、active/revision，只读管理|/iam/resources|cm_resource|
|navigation|默认 sitemap 同步、自定义菜单、分组、排序、权限过滤|/system/navigation|adm_/ptl_navigation|
|dictionary|类型、项、编码、多语言、租户覆盖|/system/dictionaries|cm_dictionary, cm_dictionary_item|
|settings|声明键、作用域值、用户偏好、配置校验|/system/settings, /profile/preferences|cm_setting|
|tenant|租户与所有者、启停/归档|/tenants|ptl_tenant|
|membership|成员、邀请、退出、所有权转移|/tenants/:id/members, /invitations|ptl_membership, ptl_invitation|
|organization|组织树、成员归属|/organizations|ptl_organization, ptl_org_member|
|workspace/project|工作空间、项目、范围绑定|/workspaces, /projects|ptl_workspace, ptl_project|
|audit|登录、操作、安全事件、导出|/audit/operations, /audit/logins, /audit/security|adm_/ptl_operation_log, login_log, cm_security_event|
|file|上传下载、文件元数据及访问|/files|cm_file|
|notification（可选）|模板、发送渠道、投递记录|/notifications|cm_notification, cm_notification_delivery|

以上为建议 API 契约，不强制独立服务。所有列表分页、排序白名单、资源声明；新增/修改/删除具体 method 见领域 schema，更新使用 PATCH，删除受引用/业务约束。Admin/Portal 可同路径但 host/realm 独立。用户和角色数据无独立“权限资源维护”编辑功能，资源由代码贡献；菜单可配置但不能新增授权。公共 UI 采用 ui-console / ui-admin / ui-portal / ui-shared。

## 逻辑表字段基线（非最终 DDL）
通用持久化字段 id/created_at/updated_at，必要 created_by/updated_by、application_id/realm/tenant_id，具体表的 scope 字段必需且索引。数据建模简洁，允许 JSON 冗余，不做不必要范式；无跨领域 FK 或 JOIN，逻辑引用通过领域服务验证。

|表（前缀按 realm）|关键字段与唯一约束|
|---|---|
|user|id, application_id, username_normalized, display_name, email_normalized, status, locale, timezone; unique(app,username_normalized)，email 唯一按策略|
|credential|user_id, type, identifier, secret_hash/ref, status, expires_at; unique(app,type,identifier)|
|session|user_id, session_hash, issued_at, expires_at, revoked_at, auth_version; unique(session_hash)|
|role|application_id, tenant_id (Portal 必需), code, name, status; unique(app,tenant,code)，Admin 无 tenant 使用独立唯一键|
|role_binding|role_id, subject_type/id, scope_type/id, tenant_id, valid_from/until, status; 防重复绑定|
|permission_grant|role_id, resource_key, data_policy_id, field_policy_id, effect; 按角色资源和策略唯一|
|cm_resource|application_id, realm, code, owner_extension, label_key, scope_type, status, revision; unique(app,realm,code)|
|cm_data_policy|app, realm, tenant/scope, resource_key, kind, expression_json, field_policy_json, version|
|navigation|app, realm/tenant, parent_id, code, label, icon, path, page_id, resource_key, sort_order, enabled, override_json|
|ptl_tenant|app, name, code, type, owner_membership_id, status, attributes_json; unique(app,code)|
|ptl_membership|tenant_id,user_id,status,joined_at; unique(tenant,user)|
|ptl_invitation|tenant_id, token_hash, invited_identity, expires_at, consumed_at, role_template_ref|
|ptl_organization / workspace / project|tenant_id, parent_id 或 workspace_id, code,name,status; unique(父范围,code)|
|cm_dictionary / item|scope, owner, code, label_i18n, value, sort_order, status; scope 内唯一|
|cm_setting|app/realm/scope_key, key, value_json, version; unique(app,realm,scope_key,key)（非空规范化 scope）|
|cm_file|scope_key, owner, object_key, name, mime,size,digest,status; unique(object_key)|
|cm_secret|scope_key, purpose, encrypted_envelope, version, status; secret ref 与业务对象关联|
|audit tables|event_id, app, realm, actor, target_scope, action, resource, result_code, request_id, detail_json, occurred_at; unique(event_id)|

索引按 app/tenant/scope/status/时间及常用筛选构建，避免 NULL 唯一性跨方言差异；禁止直接把凭据实体序列化为 DTO。逻辑表基线用于 migration/实体开发，精确长度、nullable、索引及每域 schema 在对应任务验收。共享表必须显式 app/realm/scope 约束，不能因为 cm_ 就所有人可访问。

## 默认初始化
应用启动前 idempotent seed：资源定义、默认角色模板、字典、设置、默认导航；用户自定义字段不覆盖。生产初始管理员通过受控 CLI bootstrap、一次性凭据或外部身份认证；禁止内置 admin/admin。租户 owner 初始授权只来自明确模板，不授予系统资源。
