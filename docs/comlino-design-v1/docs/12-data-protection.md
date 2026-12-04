# 12 安全基础：脱敏、加密解密、密钥及凭据

Core/security 提供 CryptoService、KeyProvider、SecretService、MaskingService、字段分类；Service 执行认证、CORS、CSRF、响应保护；Console 提供受控凭据元数据与审计管理。安全底线由应用维护者配置，插件不能降低。

|分类|举例|默认处理|
|---|---|---|
|PUBLIC|公开介绍|正常|
|INTERNAL|内部配置|授权访问|
|PERSONAL|姓名、手机号、邮箱|按字段策略 mask/omit|
|CONFIDENTIAL|证件、账号、业务敏感值|必要加密、最小授权|
|SECRET|外部 API token、连接密码|加密或外部引用，响应 omit|
|CREDENTIAL|登录密码、仅验证的 API key|不可逆哈希/带密钥摘要|
|PRIVATE_KEY|签名、主密钥|KeyProvider，优先不可导出|

`@Sensitive({type:'email',policy:'mask'})`、`@Secret({purpose:'datasource-password'})` 是可选元数据表达（亦可函数注册），不能仅依赖装饰器。框架必须在 DTO、日志、审计、导出、AI 上下文、错误、缓存、序列化统一执行；优先字段白名单，递归处理对象和数组，未知敏感类型 fail closed；password/token/authorization/cookie/private key 及其派生值禁止日志与响应。手机号保留前三后四，邮箱遮蔽本地部分，短字符串安全全遮盖；不默认开放可还原脱敏。敏感值放在 URL/query/header 等位置时也需避免采集。

## 密码与加密
- 登录密码 Argon2id，参数基于部署性能与 OWASP 建议校准；随机 salt，验证后按需 rehash，禁止可逆加密；高熵 API key 仅验证用途使用 HMAC/安全摘要及恒时比较，明文只在创建时一次性显示。
- 需要后续使用的外部 API key、模型 token、OAuth refresh token、数据源密码采用 AES-256-GCM 认证加密或外部 Secret Manager；Node crypto/成熟库，不自制算法。每个 key 下唯一 nonce（96-bit 随机并限制使用量，轮换策略），128-bit tag，解密验证失败即拒绝，不返回部分明文。
- 密文 envelope `{algorithm,keyId,keyVersion,iv,ciphertext,authTag}`，AAD 采用稳定 canonical encoding，绑定 app/realm/tenant/recordId/purpose/field（不能依赖可随意改变的字段）；使用独立用途密钥/派生，禁止重复 nonce 或不认证加密。编码 base64url；版本未知拒绝。
- 主密钥在数据库之外，开发专用 env，生产由部署 Secret 注入或 Vault/KMS。密钥与密文备份分离，限制读取权限，不进入 Git、锁文件、日志。缺失/错误密钥启动或相关功能 fail closed，不自动生成覆盖旧密钥。
- TLS 保护传输，签名按协议 Ed25519/RSA/ECDSA/HMAC，避免自制协议；加密并不替代访问控制或密码哈希。

```mermaid
flowchart LR
  A[Business plugin] --> S[Secret Service: authorize purpose + scope]
  S --> K[KeyProvider: key id/version]
  S --> C[CryptoService: authenticated encryption]
  C --> D[(Encrypted secret store)]
  K --> V[External key source]
```
`ctx.secrets.store(authz,{purpose,value}) -> secretRef`；`ctx.secrets.use(ref,executionContext,purpose,fn)` 在授权后短时解密供回调，拒绝跨租户/用途；没有通用明文读 API。业务表只存 ref；元数据返回 configured/version/updatedAt，不返回密文或明文。Secret Service 对调用者/资源/用途审计，回调异常不能泄漏明文；JS 无法保证内存彻底清零，不承诺进程内恶意插件隔离。凭据替换与业务引用事务协调，失败清理孤立 secret。

## 密钥轮换
新 keyVersion 生效后新写使用新版本；旧版本只解密；后台按批次、带版本条件重加密（避免覆盖并发更新），保留失败记录并可重试；确认业务密文及备份恢复需求后按保留策略停用旧密钥。外部签名密钥轮换支持验证旧 token 的有限窗口，泄漏时立即撤销。记录 keyId/version/actor/结果，绝不记录 key material。测试篡改 tag/AAD、密文互换、跨租户、缺 key、轮换中断、回滚与备份恢复。

## CORS/CSRF/外部接入
配置见 10 及 reference/config；cookie token 各自安全策略、Origin 白名单、禁止 credentials+wildcard、预检不执行 handler；服务端请求不依赖 CORS；OAuth/SSO 可选 provider，secret 从框架服务取得。登录限速、会话撤销、MFA 可选，管理操作强身份。生产 trusted proxy 仅允许配置的地址，禁止直接信任 X-Forwarded-*。安全头 CSP（限制脚本/iframe）、HSTS 在 HTTPS 时启用、nosniff；Pactor 外部客户端 Module 属可信脚本，禁止任意第三方 URL 注入。

## 插件信任与外部执行
可信官方/企业扩展可进程内使用 Cordis；审核、签名及依赖扫描是准入而不是沙箱。用户上传的能力工程、脚本、Agent 工具执行不进入 Comlino 进程，专用隔离 worker/container，使用短时服务凭据、限制网络/文件/资源、输出过滤。Builder 与运行时分离。报表查询引擎或知识库外部服务以 connector 扩展接入时，调用者授权及数据范围必须传递并由目标服务验证。
