# 13 Console 公共领域与数据模型

Console 包含 Admin/Portal 共用的平台领域，按领域目录组织，每个领域由一个或多个
Cordis Component 装配。身份、角色、导航等代码复用，但 Admin/Portal 的记录和身份域
相互隔离。

## 当前领域

|领域|职责|
|---|---|
|identity|用户、密码凭据、Session、登录日志|
|iam|资源、角色、grant、角色绑定、字段策略|
|tenant|租户、成员、邀请、所有权转移、TenantProfile|
|workspace / project|租户下可选的工作空间与项目范围|
|navigation|sitemap 同步、菜单排序、权限过滤|
|dictionary|字典类型、字典项、多语言与租户覆盖|
|settings|声明式配置键、作用域值与用户偏好|
|audit|操作审计、登录审计与路由审计写入|

`TenantProfile` 是租户的 1:1 普通资料，不是授权 Scope。`ORGANIZATION`、`ENTERPRISE`
等只是 `TenantType` 元数据，不构成独立组织域或组织树。

## 当前不包含

Organization 域、File 域、DataPolicy 持久化、API Key、独立安全事件审计、通知、
MFA/SSO/OIDC、S3/Redis/Vault/OTel 及外部连接器不在当前阶段；文档不为其保留领域、
路由或表设计。

## 数据边界

- Tenant 是业务隔离边界；workspace/project 是可选嵌套范围。
- 共享表使用 `cm_`，Admin/Portal 身份与业务审计表分别使用 `adm_`/`ptl_` 前缀。
- 查询必须同时带 application/realm 与请求 scope 过滤，不能因共享表前缀绕过授权。
- 凭据、Session、密钥等敏感字段不得直接序列化为 DTO。
- 资源目录由代码贡献并同步；新增资源默认无授权。
- 启动初始化只做幂等的资源/导航/字典/设置同步，不创建默认弱密码管理员。
