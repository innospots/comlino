# 14 Admin / Portal 多租户与双端运营

Admin 是运营身份域，Portal 是终端用户身份域，两者独立服务、同物理数据库、独立凭据/session/token issuer/audience/签名 key。Console 公共实现分别装配；Admin 直接通过共享领域服务访问获授权的 Portal 业务数据，不依赖 Portal HTTP 或其私有实现。生产数据库账号进一步限制；SQLite 仅依赖应用层权限，不能模拟表级授权。

## 自助租户流程
租户是普通业务数据隔离单位（企业、团队、个人等），不是后台审批开通。应用可选择注册自动创建个人/团队租户、注册后主动创建企业、邀请加入已有租户三种流程并存。默认 ACTIVE，DISABLED/ARCHIVED 受控；不强制审核。注册者身份可以加入多个租户，用户身份全局于 Portal 应用，membership 是租户关系。

```mermaid
sequenceDiagram
  participant U as User
  participant P as Portal
  participant I as Identity
  participant T as Tenant Service
  participant D as Shared DB
  U->>P: Register and create tenant / accept invitation
  P->>I: Validate identity and credentials
  P->>T: Create tenant with idempotency key
  T->>D: tx: user if needed + tenant + owner membership + owner role binding
  T->>D: tx: required initializer + critical audit
  D-->>T: commit
  T-->>P: tenant + membership
  P-->>U: session and workspace context
```
创建租户必须保证 tenant/owner membership/owner grant 原子性；`ctx.tenants.initializer` 贡献必须声明必要或可选，必要初始化同事务不得调用远端；可选在 commit 后幂等执行，失败可补偿。邀请 token 随机、哈希保存、过期、一次消费，绑定目标身份；并发加入不重复。所有者转移需受控事务，禁止删除最后 owner。租户停用撤销有效上下文、会话或该租户访问权限；停用不删数据。

## Context 切换
登录后返回可访问租户清单；选定 tenant/workspace/project 后服务端校验 membership/父关系和角色绑定，重新计算权限、菜单、语言及数据范围。客户端发送选择 ID，服务端不信任角色。多个浏览器 tab 可各自 scope，避免将当前租户放全局 session 可变字段导致串扰；请求携带明确 scope selector 并逐次校验。退出/切换使前端缓存失效，SSE/WS 旧 scope 断开或重建。

## Admin 运营
功能：运营账号与角色、租户列表/详情、Portal 用户查询、成员/空间只读（默认）、租户启停、审计、扩展部署状态；业务领域可以贡献运营 API 和 Pactor Module。Admin 查询/修改必须具备运营资源、目标 tenant policy 以及必要 SupportAccess；禁止通用 impersonate 和直接读取密码/secret。必要支持访问保留原操作者、目标 tenant、理由、到期、审批引用（可选）和审计；不得用 Portal 身份绕过。普通租户创建不走 SupportAccess。

## 共享数据库访问
两个服务的 IAM 表隔离，共用 cm_ 公共目录和 Portal 数据仅按权限；Admin 访问 Portal 使用 Console shared domain core，Repository 支持专用 OperationsContext；生产 DB 用户分别授权。迁移由统一任务使用 migration owner，不能两个 app 各自 schema update。应用 appId/realm 明确，双端关联由部署配置指定，而非假设 appId 相同；跨应用安装同一扩展不共享授权记录。业务扩展两端版本兼容矩阵纳入部署计划。

## 启动初始化
启动初始化是可选能力，不替代生产管理员开通流程：

```text
apps/admin/config/bootstrap/{roles.yaml,users.yaml}
apps/portal/config/bootstrap/{roles.yaml,users.yaml}
```

- 文件不存在：跳过初始化。
- 顺序：角色 → 角色资源 → 用户 → 用户角色绑定。
- 角色 `resources` 直接使用已注册的扁平 resource code；`administrator: true` 获得该
  realm 全部资源。
- Admin 角色是 system scope；用户绑定在 system scope。保留受控的环境变量 bootstrap
  作为首次管理员入口。
- Portal 角色是 tenant scope；bootstrap 用户走正常注册流程创建个人 Tenant，然后在
  该 Tenant 内创建声明角色并绑定。
- 幂等：已有用户不覆盖密码；已有角色/绑定不重复创建；未知 resource 跳过并报告。
- 示例账号、默认密码只用于 dev/test；生产必须替换或将 bootstrap 视为部署密钥流程。

## 验收
注册自助无需审批，重复请求幂等；邀请重放拒绝；多 tenant 切换、最后 owner 保护、停用及权限撤销；Admin/Portal token 互拒，运营无权目标拒绝、审计记录原 actor，Admin DB 禁止凭据列；双端共库迁移只一次，任何一个端可独立停止而另一端正常运行。
