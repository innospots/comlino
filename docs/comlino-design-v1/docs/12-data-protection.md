# 12 安全基础：脱敏、加密、密钥与凭据

Core/security 提供加密、KeyProvider、Secret、脱敏与密码能力；Service 执行认证、
CORS、CSRF、安全头；Console 提供凭据元数据与审计。安全底线由应用维护者配置，扩展
不能降低。

|分类|举例|默认处理|
|---|---|---|
|PUBLIC|公开介绍|正常|
|INTERNAL|内部配置|授权访问|
|PERSONAL|姓名、手机号、邮箱|按字段策略 mask/omit|
|CONFIDENTIAL|证件、账号、业务敏感值|必要加密、最小授权|
|SECRET|外部 token、连接密码|加密或外部引用，响应 omit|
|CREDENTIAL|登录密码|不可逆哈希|
|PRIVATE_KEY|签名、主密钥|KeyProvider，优先不可导出|

脱敏必须在 DTO、日志、审计、错误和导出统一执行；password/token/authorization/cookie
及派生值禁止进入日志或响应。未知敏感类型按 fail closed 处理。

## 密码与会话

- 密码使用 Argon2id，随机 salt，验证后按需 rehash。
- Session 只保存键控摘要，使用常量时间比较；Cookie 使用 HttpOnly/SameSite，生产
  `Secure`，写操作校验 CSRF。
- 密码、Token、密文、SQL、堆栈和文件路径不得进入日志、错误、URL 或审计详情。

## 加密与密钥

- 需要后续使用的 secret 使用 AES-256-GCM envelope，包含 keyId/version、nonce、tag
  和 AAD；AAD 绑定 app/realm/tenant/record/purpose。
- 主密钥在数据库之外，由部署环境或外部 Secret Manager 注入；缺失或错误时 fail closed。
- 轮换时新写用新版本，旧版本只解密；重加密带版本条件，避免覆盖并发更新。
- 外部签名密钥轮换保留有限验证窗口；泄漏时立即撤销。

## CORS / CSRF / 头部

Cookie 认证请求必须校验 Origin 白名单与 CSRF，禁止 credentials + wildcard；预检不
执行业务 handler。服务端请求不依赖 CORS。生产 trusted proxy 只接受配置地址，不直接
信任 `X-Forwarded-*`。启用 CSP、HSTS（HTTPS）和 nosniff。

## 验证

覆盖篡改 tag/AAD、密文互换、跨租户 secret、缺 key、轮换中断、CSRF/CORS、脱敏泄漏、
会话撤销和审计失败路径。加密不替代访问控制或密码哈希。
