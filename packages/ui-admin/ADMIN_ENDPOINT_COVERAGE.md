# Admin 接口与页面覆盖清单

此清单按 `packages/admin/src` 注册的接口核对。页面可共享一个业务流程，
不要求每个接口对应独立路由；无法安全形成完整交互的接口注明原因。
可选能力的接口仅在对应 capability 启用时注册。

| 方法和路径 | 页面或状态 |
| --- | --- |
| POST `/api/auth/login` | `ui-admin/login` 登录页 |
| POST `/api/auth/logout` | `ui-portal/account` 的退出登录 |
| GET `/api/auth/me` | `ui-portal/account`，系统设置页用于识别 realm |
| POST `/api/auth/password` | `ui-portal/account` 修改密码、`ui-admin/change-password` 强制改密 |
| GET `/api/auth/sessions` | `ui-portal/sessions` |
| DELETE `/api/auth/sessions/:id` | `ui-portal/sessions` 吊销会话 |
| POST `/api/auth/contact/otp` | 暂不提供页面：Admin 登录用户发送邮箱/手机号绑定验证码，UI 由业务系统单独实现 |
| POST `/api/auth/contact/bind` | 暂不提供页面：Admin 登录用户校验并绑定邮箱/手机号，UI 由业务系统单独实现 |
| POST `/api/auth/password/forgot` | 暂不提供页面：Admin 忘记密码申请验证码（邮箱/手机号），UI 由业务系统单独实现 |
| POST `/api/auth/password/reset` | 暂不提供页面：Admin 用邮箱/手机号验证码重置密码，UI 由业务系统单独实现 |
| POST `/api/auth/register` | Admin 明确禁止自助注册，该接口始终拒绝，不提供注册页面 |
| GET `/api/iam/users` | `ui-admin/console-users` 用户管理列表 |
| POST `/api/iam/users` | `ui-admin/console-users` 新建用户并绑定角色，首次登录强制改密 |
| GET `/api/iam/users/:id` | `ui-admin/console-users` 详情 |
| POST `/api/iam/users/:id/disable` | `ui-admin/console-users` 停用 |
| POST `/api/iam/users/:id/reset-password` | `ui-admin/console-users` 重置密码：留空生成 7 天随机临时密码，或手动设置；吊销会话并强制重新登录/改密 |
| GET `/api/iam/roles` | `ui-admin/iam` |
| POST `/api/iam/roles` | `ui-admin/iam` 新建 |
| PATCH `/api/iam/roles/:id` | `ui-admin/iam` 编辑 |
| DELETE `/api/iam/roles/:id` | `ui-admin/iam` 删除 |
| GET `/api/iam/roles/:id` | `ui-admin/iam-detail` 详情
| GET `/api/iam/roles/options` | `admin-bindings` 角色选项 |
| GET `/api/iam/resources/options` | `ui-admin/iam-detail` 资源选项
| GET `/api/iam/resources/catalog` | `ui-admin/iam-detail` 权限目录 |
| GET `/api/iam/roles/:id/grants/keys` | `ui-admin/iam-detail` 读取简单授权 |
| PUT `/api/iam/roles/:id/grants/keys` | `ui-admin/iam-detail` 保存简单授权；含 DENY 或字段策略时服务端拒绝简化替换 |
| GET `/api/iam/roles/:id/grants` | `ui-admin/iam-detail` 完整授权详情，包括效果和字段策略 |
| PUT `/api/iam/roles/:id/grants` | 暂不提供高级授权编辑：接口整体替换授权，写入契约不接受读取结果中的 `fieldPolicyId`。为防止丢失关联策略，服务端会拒绝替换含关联策略的授权；需先补齐策略解析、可往返的写入契约和并发保护 |
| GET `/api/iam/bindings` | `ui-admin/admin-bindings` |
| POST `/api/iam/bindings` | `ui-admin/admin-bindings` 用户或服务角色绑定 |
| DELETE `/api/iam/bindings/:id` | `ui-admin/admin-bindings` 撤销绑定 |
| GET `/api/tenants` | `ui-admin/console-tenants` |
| GET `/api/tenants/:id` | `ui-admin/console-tenants` 详情 |
| POST `/api/tenants/:id/disable` | `ui-admin/console-tenants` 停用 |
| GET `/api/tenants/:id/members` | `ui-admin/console-tenants` 成员详情 |
| GET `/api/tenants/:id/profile` | `ui-admin/console-tenants` 的租户资料详情；需要启用 `tenantProfile` |
| PUT `/api/tenants/:id/profile` | `ui-admin/console-tenants` 的资料编辑；需要启用 `tenantProfile`。页面编辑常用字段，保留未展示的头像、语言、时区和扩展元数据 |
| GET `/api/system/dictionaries` | `ui-admin/dictionaries` 列表与有效条目详情 |
| PUT `/api/system/dictionaries/:namespace/:code` | 暂不提供编辑：该接口整体替换条目并将写入条目设为有效，但读取接口只返回有效条目；保存会丢失停用条目，需要先补齐完整读取和并发保护 |
| GET `/api/system/settings` | `ui-admin/settings` |
| PUT `/api/system/settings/:key` | `ui-admin/settings` 支持字符串、数字、布尔；JSON 与机密类型暂不开放编辑 |
| GET `/api/profile/preferences` | `ui-portal/preferences` |
| PUT `/api/profile/preferences/:key` | `ui-portal/preferences` 支持字符串、数字、布尔；JSON 与机密类型暂不开放编辑 |
| GET `/api/audit/operations` | `ui-admin/console-audit` 查询和筛选 |
| GET `/api/audit/operations/export` | `ui-admin/console-audit` 导出最近 200 条 CSV |
| GET `/api/audit/logins` | `ui-admin/login-audit` 查询和筛选 |
| GET `/api/system/navigation` | 暂不建设置页面：接口读取数据库导航贡献，而实际侧栏来自 Pactor sitemap，二者不是同一数据源 |
| PATCH `/api/system/navigation/:code` | 暂不建设置页面：修改此接口不会改变当前侧栏；需要先对齐导航数据源 |
| GET `/api/operations/tenants` | `ui-admin/tenants` |
| GET `/api/operations/tenants/:id` | `ui-admin/tenants` 详情 |
| POST `/api/operations/tenants/:id/disable` | `ui-admin/tenants` 停用 |
| GET `/api/operations/users` | `ui-admin/users` Portal 用户列表 |
| GET `/api/operations/audit` | `ui-admin/audit` Portal 操作审计 |

菜单可见性由 sitemap 页面的资源要求和 IAM 有效资源共同决定。
管理员在角色详情的「权限设置」中维护页面资源，再在角色绑定中把角色授给用户；
直接访问页面和业务 API 时仍由服务端独立鉴权。

工作区、工作区成员和项目属于 Portal 的租户业务范围，Admin 不注册这些
接口或相应页面。Admin 使用系统级权限管理租户记录和租户资料，不要求
平台管理员成为目标租户成员；Portal 的租户成员和工作区范围检查保持不变。
