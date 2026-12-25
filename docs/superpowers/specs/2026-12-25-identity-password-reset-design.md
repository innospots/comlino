# 忘记密码 / OTP 重置设计

- 日期：2026-12-25
- 状态：设计待确认
- 范围：`@comlino/base`、`@comlino/console`（identity）、`@comlino/portal`（identity）、`@comlino/admin`（identity）、默认库 schema
- 不在范围内：Pactor 页面/UI（由各自系统单独实现）、真实邮件/短信发送实现、数据库 outbox 投递器

## 1. 目标与已确认决策

实现“忘记密码 → 邮箱或手机收到验证码 → 输入新密码完成重置”的后端链路，只交付接口、服务、仓储与实体表层面：

1. 新建**单张** OTP 表 `cm_otp`，带 `realm`、`channel` 字段区分身份域和发送渠道，并保存有效期、状态等必要字段。
2. 支持**两种找回渠道**：`email`（发送带验证码的重置链接）与 `sms`（发送短验证码）；两者共用同一套 `PasswordResetService`、`cm_otp` 表与重置接口。
3. OTP 的发送通过现有进程内事件总线 `domainEvents`（`CordisEventBus` + `DomainEvent<T>`）解耦；框架只发布事件，不做真实邮件/短信下发，由外部扩展监听事件实现。
4. `adm_user` 与 `ptl_user` 两张用户表新增手机号字段 `phone_normalized`。
5. 新增通用重置流程服务 `PasswordResetService`；Portal 与 Admin 各自有独立的用户查找/落库仓储与服务实现，不复用对方实体。
6. 重置页只要求“新密码 + 确认新密码”；服务端重置接口只接收 `code + newPassword + 身份标识（email 或 phone）`，**不需要旧密码**。
7. 仅提供 Portal 与 Admin 的 public HTTP endpoint，不新增页面或 UI 模块。

设计约定：邮箱与手机号在 `adm_user` / `ptl_user` 上增加非空唯一约束（可空列，三种方言都允许多个 NULL）；升级已有库前需先清理重复的 `email_normalized` / `phone_normalized`。

## 2. 总体结构

```text
外部扩展 listener（框架外，按 channel 发邮件或短信）
        ▲
        │ domainEvents: 'identity.otp.send'
        │
OtpService（console，共享） ──▶ OtpRepository ──▶ OtpEntity（cm_otp）
        ▲
        │
PasswordResetService（console，通用流程：申请/校验/改密/撤销会话/审计）
        ▲                                   ▲
        │ 注入 PasswordResetTarget          │ 注入 PasswordResetTarget
PortalPasswordResetService          AdminPasswordResetService
  + PortalPasswordResetRepository     + AdminPasswordResetRepository
  （ptl_user/ptl_credential/          （adm_user/adm_credential/
    ptl_session）                       adm_session）

公开端点（两个 realm 各自注册）：
  POST /api/auth/password/forgot   { email } 或 { phone }
  POST /api/auth/password/reset    { email | phone, code, newPassword }
```

## 3. 事件契约（`@comlino/base`）

新增 `packages/base/src/identity-events.ts` 并从 `packages/base/src/index.ts` 导出。外部扩展的 peer 依赖是 `@comlino/base` / `@comlino/core` / `@comlino/service`，不依赖 `@comlino/console`，因此契约放 base。

```ts
export const IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'

export type IdentityOtpRealm = 'portal' | 'admin'
export type IdentityOtpChannel = 'email' | 'sms'
export type IdentityOtpPurpose = 'password_reset'

export interface IdentityOtpSendPayload {
  otpId: string
  applicationId: string
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  /** 规范化后的目标地址：邮箱或手机号 */
  target: string
  /** 明文验证码，仅出现在事件载荷中；绝不入库、日志或审计 */
  code: string
  expiresAt: Date
}
```

发布信封使用 `DomainEvent<IdentityOtpSendPayload>`：`type = IDENTITY_OTP_SEND_EVENT`、`version = 1`、`scope = { type: 'system' }`、`actor = { id: 'system', kind: 'system', purpose: 'identity' }`、`correlationId = 请求 requestId 或新 UUID`。

扩展监听示例（框架外实现，按渠道分别处理）：

```ts
const bus = ctx.get('domainEvents') as EventBus
const dispose = bus.subscribe<IdentityOtpSendPayload>(
  IDENTITY_OTP_SEND_EVENT,
  async (event) => {
    const { channel, target, code } = event.payload
    if (channel === 'email') {
      const link = `${appBaseUrl}/reset-password?email=${encodeURIComponent(target)}&code=${encodeURIComponent(code)}`
      await mailer.send({ to: target, subject: '重置密码', html: link })
    } else {
      await sms.send({ to: target, text: `您的密码重置验证码为 ${code}，15 分钟内有效。` })
    }
  },
  'my-notification-extension'
)
```

约定：监听器不得记录 `code`；组件卸载时调用返回的 disposer。邮箱链接同时携带 `email` 与 `code`，手机短信只携带验证码（UI 侧引导用户填写手机号）。

## 4. 数据模型与迁移

### 4.1 `cm_otp`（共享表，实体 `OtpEntity`）

文件：`packages/console/src/identity/domain/entity/otp.entity.ts`，`@Entity({ tableName: 'cm_otp' })`，主键前缀 `otp`。

| 列 | 类型 | 约束/说明 |
|---|---|---|
| `otp_id` | varchar(32) | PK，`createEntityId`，前缀 `otp` |
| `application_id` | varchar(64) | 非空，作用域隔离 |
| `realm` | varchar(16) | 非空，`portal` / `admin` |
| `purpose` | varchar(32) | 非空，当前为 `password_reset` |
| `channel` | varchar(16) | 非空，`email` / `sms` |
| `target` | varchar(256) | 非空，规范化邮箱或手机号 |
| `user_id` | varchar(32) | 非空，绑定用户 |
| `code_hash` | varchar(128) | 非空，`TokenService.digestToken(code)` 的 HMAC 摘要 |
| `status` | varchar(16) | 非空，默认 `ACTIVE`；`ACTIVE` / `CONSUMED` / `REVOKED` |
| `attempts` | integer | 非空，默认 `0`，校验失败次数；达到上限后置 `REVOKED` |
| `expires_at` | datetime | 非空 |
| `consumed_at` | datetime | 可空 |

实体继承 `BaseEntity`（含 `created_at` / `updated_at`，`created_at` 用于冷却判断）。

索引与约束：

- `(application_id, realm, purpose, channel, target, status)` 普通索引，用于冷却判断、按目标校验和作废旧码。
- `(code_hash)` 普通索引（**非唯一**：短信短码可能在不同用户间重复，校验按 target 定位记录后再做摘要比对）。
- `(user_id)` 普通索引。

注册：把 `OtpEntity` 加入 `packages/console/src/preset.ts` 的 `consoleEntities()` 返回值，Portal/Admin 两类 preset 自动带上。

### 4.2 用户表手机号字段与唯一约束

- `packages/console/src/identity/domain/entity/user.entity.ts` 的 `UserBase` 新增：

  ```ts
  @Property({ type: 'string', length: 64, nullable: true })
  phoneNormalized?: string
  ```

  由 `AdminUserEntity`（`adm_user`）和 `PortalUserEntity`（`ptl_user`）继承。
- `packages/admin/src/identity/domain/entity/admin-user.entity.ts` 与 `packages/console/src/identity/domain/entity/portal-user.entity.ts` 各新增两个唯一约束：
  - `@Unique({ properties: ['applicationId', 'emailNormalized'] })`
  - `@Unique({ properties: ['applicationId', 'phoneNormalized'] })`
- `IdentityService.register` 与 `AdminUserService.createUser` 的输入增加 `phone?: string`；`SafeUser` 增加 `phone?: string`；`identity.constants.ts` 增加 `PHONE` 校验与 `normalizePhone`（去空白与连字符、保留可选前导 `+` 后匹配 `^\+?[0-9]{5,20}$`）。注册/建用户时重复邮箱或手机号返回 `ConflictError`（`field: 'email' | 'phone'`）。
- 请求 schema（`packages/portal/src/identity/domain/request/identity.schema.ts`、`packages/admin/src/identity/domain/request/identity.schema.ts`）在注册/建用户请求中增加 `phone: { type: 'string', maxLength: 32 }`。
- `PortalBootstrapUser.mobile` / `AdminBootstrapUser.mobile` 本期不接线，保持现状。

### 4.3 迁移版本

新增 `schemas/database/versions/2026-12-25_01-identity-otp/`（`schemaVersion: 5`，`fromSchemaVersion: 4`，`toSchemaVersion: 5`，`breaking: false`）：

- `sqlite/upgrade.sql` / `mysql/upgrade.sql` / `postgresql/upgrade.sql` 三方言均包含：
  1. `adm_user`、`ptl_user` 增加 `phone_normalized varchar(64) null`；
  2. 新建 `cm_otp` 及 3 组索引；
  3. `adm_user`、`ptl_user` 增加 `(application_id, email_normalized)` 和 `(application_id, phone_normalized)` 唯一索引。
- `manifest.json` 与 `versions/index.json` 由 `pnpm schema:generate` 维护，不手改；`schemas/database/README.md` 表清单补充 `cm_otp`（27 张业务表）并记录升级前清理重复邮箱/手机号的步骤（因为新增唯一约束，若存量重复将导致升级失败，需在操作说明与 CHANGELOG 注明）。
- 同步刷新 `schemas/database/latest/` 与 `packages/cli/templates/database/`，通过 `pnpm schema:test`。

## 5. 服务与仓储

### 5.1 `OtpRepository`（`packages/console/src/identity/repository/otp.repository.ts`）

封装 `db.boundaryRepository(OtpEntity, { applicationId })`，提供：

- `insert(input: NewOtpRecord): Promise<OtpEntity>`
- `findActiveByTarget(filter: { realm, purpose, channel, target }): Promise<OtpEntity | undefined>`（按 `created_at desc` 取最新 ACTIVE）
- `revokeActiveByTarget(filter: { realm, purpose, channel, target }): Promise<number>`
- `revokeActiveByUser(filter: { realm, purpose, userId }): Promise<number>`
- `markConsumed(otpId: string, now: Date): Promise<boolean>`：条件更新
  `where otp_id = ? and status = 'ACTIVE'` → `status = 'CONSUMED', consumed_at = now`，以影响行数是否大于 0 判定是否抢到消费权。
- `incrementAttempts(otpId: string): Promise<number>`：`attempts = attempts + 1` 并返回新值。
- `markRevoked(otpId: string): Promise<void>`：校验失败达到上限后置 `status = 'REVOKED'`。

### 5.2 `OtpService`（`packages/console/src/identity/service/otp.service.ts`）

依赖：`DatabaseService`、`TokenService`、`EventBus`、`OtpRepository`；选项：`applicationId`、`realm`、`ttlMs`（默认 `PASSWORD_RESET_OTP_TTL_MS = 15 * 60 * 1000`）、`resendIntervalMs`（默认 `OTP_RESEND_INTERVAL_MS = 60 * 1000`）、`maxAttempts`（默认 `MAX_OTP_ATTEMPTS = 5`）、`onDeliveryError?`（默认写日志，日志中不得包含明文 `code`）。

验证码格式按渠道区分：

- `channel = 'email'`：高熵链接令牌，`tokens.createToken(ttlMs)` 生成（32 字节 base64url，约 43 字符）。
- `channel = 'sms'`：6 位数字短码，`crypto.randomInt(0, 1_000_000)` 左侧补零到 6 位；使用 CSPRNG，无模偏差。

两种渠道都以 `tokens.digestToken(code)` 作为 `code_hash` 落库。

方法：

- `issue(input: { purpose, channel, target, userId, correlationId? }): Promise<IssueOtpResult>`
  1. 查 `findActiveByTarget({ realm, purpose, channel, target })`；若存在 `created_at + resendIntervalMs > now` 的 ACTIVE 记录，返回 `{ issued: false, reason: 'throttled' }`，不写库、不发事件。
  2. 事务内：`revokeActiveByTarget` 作废旧 ACTIVE 记录 → 按渠道生成 code → `insert` 新记录（`status: 'ACTIVE'`、`codeHash`、`expiresAt`、`attempts: 0`）。
  3. 事务提交后发布 `identity.otp.send` 事件；`listenerCount(IDENTITY_OTP_SEND_EVENT) === 0` 时记录 warn。
  4. 返回 `{ issued: true, otpId, expiresAt }`；**不返回明文 code**（明文只经事件交给监听器）。
- `verify(input: { realm?, purpose, channel, target, code }): Promise<OtpEntity | undefined>`
  1. 按 `(realm, purpose, channel, target)` 查当前有效记录；不存在、已非 ACTIVE、`expiresAt <= now` 或 `attempts >= maxAttempts` 返回 `undefined`。
  2. 用 `tokens.verifyToken(code, record.codeHash)` 做常量时间比对；不匹配时调用 `incrementAttempts`，新值达到 `maxAttempts` 时 `markRevoked`，返回 `undefined`。
  3. 匹配则返回记录，不修改状态。
- `consume(otpId: string): Promise<boolean>`：委托 `markConsumed`，在调用方事务内执行，保证同一验证码并发提交只有一次成功。
- `revokeActive(input: { realm?, purpose, userId?, target? }): Promise<number>`：重置成功后作废该用户其余 ACTIVE 重置码。
- `findActive(filter: { realm, purpose, channel, target }): Promise<OtpEntity | undefined>`：查询接口，供测试/排查。

事件发布失败语义：`publish` 被 `try/catch` 包裹；失败时调用 `onDeliveryError` 记录错误（不含 `code`）并返回成功，不让发送通道故障改变接口响应或暴露账号存在性；OTP 记录保持 ACTIVE，用户可在冷却后重试。当前不使用 outbox 重试。

### 5.3 `PasswordResetService`（`packages/console/src/identity/service/password-reset.service.ts`）

通用忘记密码流程，realm 差异通过端口注入：

```ts
export interface PasswordResetTarget {
  /** 按规范化邮箱定位 ACTIVE 用户及其 ACTIVE 密码凭据 */
  findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined>
  /** 按规范化手机号定位 ACTIVE 用户及其 ACTIVE 密码凭据 */
  findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined>
  /** 按 userId 定位 ACTIVE 用户及其当前密码哈希 */
  findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined>
  /** 更新密码哈希、清 expiresAt、passwordChangeRequired=false、撤销该用户全部会话 */
  applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void>
}
```

依赖与选项：`applicationId`、`realm`、`otp: OtpService`、`target: PasswordResetTarget`、`passwords: PasswordHasher`、`db: DatabaseService`、`onAudit?`。

方法：

- `requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void>`
  1. **恰好**提供 `email` 或 `phone` 之一；两者都缺失或都提供时抛 `ValidationError`（字段 `email`/`phone`）。
  2. 规范化并校验标识：邮箱复用 `EMAIL` 规则、手机号复用 `PHONE` 规则；格式非法抛 `ValidationError`。
  3. 由渠道决定解析方式：`email → channel 'email' → target.findActiveUserByEmail`；`phone → channel 'sms' → target.findActiveUserByPhone`；找不到（未注册、已停用、未绑定该联系方式）直接返回，不抛错、不发事件。
  4. `otp.issue({ purpose: 'password_reset', channel, target, userId, correlationId })`；被冷却节流时同样直接返回。
  5. 发出时记录审计 `PASSWORD_RESET_REQUESTED`（`userId`、`channel`、`ip`、`userAgent`，不含 `code`）。
- `resetPassword(input: { email?: string; phone?: string; code: string; newPassword: string }): Promise<void>`
  1. 必须**恰好**提供 `email` 或 `phone` 之一，并规范化校验；非法标识抛 `ValidationError`。
  2. 新密码长度 8–128，否则抛现有 `ValidationError`（字段 `newPassword`）。
  3. 由标识确定 `channel` 与 `target`，调用 `otp.verify({ realm, purpose: 'password_reset', channel, target, code })`；返回 `undefined`（不存在/过期/已消费/错误码/尝试超限/非本 realm/渠道或目标不匹配）统一抛 `BusinessError(ConsoleCodes.PASSWORD_RESET_INVALID_CODE, { field: 'code' })`，不区分原因。
  4. `target.findActiveUserById(otp.userId)`；用户已停用或不存在同样返回上述通用错误。
  5. 用 `passwords.verify(user.passwordHash, newPassword)` 判断新密码是否与旧密码相同，相同抛 `BusinessError(ConsoleCodes.PASSWORD_UNCHANGED, { field: 'newPassword' })`。
  6. `passwords.hash(newPassword)`。
  7. 在 `db.transaction(serviceContext, ...)` 内：
     - `otp.consume(otp.otpId)` 返回 false（并发已消费）→ 抛通用无效码错误；
     - `target.applyPasswordReset({ userId, passwordHash })`；
     - `otp.revokeActive({ realm, purpose: 'password_reset', userId })`；
     - 审计 `PASSWORD_RESET_COMPLETED`（`actorId = targetId = userId`）。
  8. 不创建会话，不自动登录；调用方 UI 成功后引导回登录页。

### 5.4 Portal / Admin 专属实现

Portal（`packages/portal`）：

- `src/identity/repository/portal-password-reset.repository.ts` → `PortalPasswordResetRepository implements PasswordResetTarget`，用 `db.boundaryRepository(PortalUserEntity, { applicationId })`、`PortalCredentialEntity`、`PortalSessionEntity`（会话仓储沿用 IdentityService 的 `{}` 作用域 + `userId` 过滤）实现：按 `emailNormalized` 找 ACTIVE 用户及 ACTIVE 密码凭据；按 `phoneNormalized` 找 ACTIVE 用户及 ACTIVE 密码凭据；按 `userId` 找用户与凭据哈希；重置时更新 `ptl_credential.secret_hash`、`expires_at = null`，`ptl_user.password_change_required = false`，撤销该用户全部未撤销 `ptl_session`。
- `src/identity/service/portal-password-reset.service.ts` → `PortalPasswordResetService`：构造 `PasswordResetService`（`realm: 'portal'`，注入上面的 repository），暴露 `requestReset` / `resetPassword`。
- 审计：`PasswordResetService` 接受 `onAudit(event: IdentityAuditEvent)`；Portal 组件在构造时传入回调，将 `PASSWORD_RESET_REQUESTED` / `PASSWORD_RESET_COMPLETED` 写入 `AuditService.record`（`resource: 'identity.auth'`，`scopeKey: 'system'`，`actorId`/`targetId` 取事件中的 `userId`，不含验证码）。

Admin（`packages/admin`）：

- `src/identity/repository/admin-password-reset.repository.ts` → `AdminPasswordResetRepository implements PasswordResetTarget`，基于 `adm_user` / `adm_credential` / `adm_session`，逻辑与 Portal 对应但只使用 Admin 实体。
- `src/identity/service/admin-password-reset.service.ts` → `AdminPasswordResetService`：构造 `PasswordResetService`（`realm: 'admin'`）；Admin 专属规则（仅 ACTIVE admin 用户、审计归属等）在本服务/仓储中实现；审计回调由 Admin 组件写入 `AuditService.record`，口径同 Portal。

### 5.5 装配

- `packages/console/src/identity/component.ts`：
  - `createIdentityComponent` 的 `inject` 增加 `'domainEvents'`；
  - 创建 `OtpService`（`db`、`security.tokens`、`ctx.get('domainEvents')`、`applicationId`、`realm`）并 `ctx.provide('identityOtp', otp)`，在 `declare module 'cordis'` 增加 `identityOtp: OtpService`。
- `packages/console/src/identity/index.ts` 与 `packages/console/src/index.ts` 导出 `OtpEntity`、`OtpRepository`、`OtpService`、`PasswordResetService`、`PasswordResetTarget` 及相关类型。
- `packages/portal/src/component.ts` 的 `portal.endpoints` 注入增加 `'identityOtp'`，构造 `PortalPasswordResetRepository` / `PortalPasswordResetService` 并传入 `registerIdentityEndpoints` 新增的 `passwordReset` 选项。
- `packages/admin/src/component.ts` 的 `admin.endpoints` 注入增加 `'identityOtp'`，构造 `AdminPasswordResetRepository` / `AdminPasswordResetService` 并传入 Admin 的 `registerIdentityEndpoints` 新增的 `passwordReset` 选项。

## 6. HTTP 接口契约

Portal 与 Admin 各自是独立进程/身份域，两个 realm 都注册相同的两条相对路径。

### 6.1 申请重置 `POST /api/auth/password/forgot`

- Route id：`identity.auth.password.forgot`；`access: { type: 'public' }`；标签 `identity/auth`。
- 请求 schema（`additionalProperties: false`）：

  ```json
  {
    "email": "string (可选, maxLength 256)",
    "phone": "string (可选, maxLength 32)"
  }
  ```

  `email` 与 `phone` **必须且只能提供一个**，由 service 校验，否则返回 `400` 参数校验错误。

- 行为：`channel = email ? 'email' : 'sms'`，调用本 realm 的 `requestReset({ email | phone, ip, userAgent })`。
- 响应：成功统一 `200`：

  ```json
  { "success": true, "code": "OK", "data": { "accepted": true }, "requestId": "..." }
  ```

  未知邮箱/手机号、已停用用户、未绑定该联系方式、冷却期内重复申请都返回同样的 `200 { accepted: true }`；标识格式非法返回 400 校验错误。
- 不设置 cookie，不暴露是否已发送。

### 6.2 提交重置 `POST /api/auth/password/reset`

- Route id：`identity.auth.password.reset`；`access: { type: 'public' }`；标签 `identity/auth`。
- 请求 schema（`additionalProperties: false`）：

  ```json
  {
    "email": "string (可选, maxLength 256)",
    "phone": "string (可选, maxLength 32)",
    "code": "string (required, minLength 6, maxLength 128)",
    "newPassword": "string (required, minLength 8, maxLength 128)"
  }
  ```

  `email` 与 `phone` **必须且只能提供一个**，与申请时使用的渠道一致；邮箱链接把 `email` 与 `code` 一起放在 URL 中，手机短信场景由调用方 UI 引导用户填写手机号与 6 位验证码。

- 行为：调用本 realm 的 `resetPassword({ email | phone, code, newPassword })`。
- 响应：成功 `200`：

  ```json
  { "success": true, "code": "OK", "data": { "reset": true }, "requestId": "..." }
  ```

- 失败：
  - 验证码无效/过期/已使用/尝试次数超限/标识或渠道不匹配/属于另一 realm：`400 CONSOLE.PASSWORD_RESET_INVALID_CODE`；
  - 新密码过短/过长：`400` 参数校验错误（字段 `newPassword`）；
  - 新密码与旧密码相同：`422 CONSOLE.PASSWORD_UNCHANGED`。

文件：

- Portal：`packages/portal/src/identity/endpoint/request-password-reset.endpoint.ts`、`packages/portal/src/identity/endpoint/reset-password-by-code.endpoint.ts`，在 `register-identity-endpoints.ts` 注册。
- Admin：`packages/admin/src/identity/endpoint/request-password-reset.endpoint.ts`、`packages/admin/src/identity/endpoint/reset-password-by-code.endpoint.ts`，在 `register-identity-endpoints.ts` 注册。
- 请求/响应 schema 放到各自 `identity/domain/request/identity.schema.ts`。

## 7. 错误码、消息与审计

- `packages/console/src/shared/domain/constant/console.constants.ts`：
  - `ConsoleCodes` 新增 `PASSWORD_RESET_INVALID_CODE: { httpStatus: 400, messageKey: 'console.passwordResetInvalidCode' }`；
  - `CONSOLE_MESSAGES` 增加 zh-CN `"重置验证码无效或已过期"`、en-US `"The reset code is invalid or has expired"`。
- `IdentityAuditEvent['action']` 联合类型新增 `PASSWORD_RESET_REQUESTED`、`PASSWORD_RESET_COMPLETED`（保留现有 `PASSWORD_RESET` 供管理员重置使用）；`PASSWORD_RESET_REQUESTED` 携带 `channel`（`email` / `sms`）。
- 审计事件与记录只包含 `userId` / `actorId` / `targetId` / `channel` / `ip` / `userAgent`，**不包含验证码明文**；也不记录验证码摘要。

## 8. 安全属性

- 防账号枚举：`forgot` 对存在/不存在/停用/节流一律返回相同成功响应；`reset` 对不存在的目标、过期、已消费、错误码、尝试超限、跨 realm 的请求返回同一个错误码与消息。
- 验证码存储：只存 `TokenService.digestToken(code)` 的 HMAC 摘要；明文只存在于内存与 `identity.otp.send` 事件载荷中。
- 短码防爆破：短信 6 位码按 `(realm, purpose, channel, target)` 定位记录后做常量时间摘要比对；失败累加 `attempts`，达到 5 次将记录置 `REVOKED`；默认 15 分钟有效。
- 一次性与时效：`consume` 通过条件更新保证并发提交只有一次成功；新申请作废旧码；同一目标 60 秒冷却防止轰炸。
- 域隔离：`cm_otp` 虽为共享表，但 `verify`、`revokeActive` 等查询强制带 `applicationId + realm + purpose + channel + target`；Portal 的验证码无法在 Admin 端点通过校验，反之亦然；邮箱码不能在手机号入参下通过校验，反之亦然。
- 会话处理：重置成功撤销该用户全部会话（包括旧 token/cookie），清 `passwordChangeRequired` 与密码 `expiresAt`；不自动登录。
- 敏感信息：事件、日志、审计、错误响应均不包含验证码；外部监听器需自行确保邮件/短信与链接地址安全（由调用方 UI 设置 `Referrer-Policy: no-referrer` 等）。

## 9. 失败与边界语义

- 事件无监听器：`OtpService` 记录 warn，OTP 记录照常保存，接口仍返回成功；由部署方负责安装发送扩展。
- 监听器抛错：`OtpService` 捕获并记录错误（不含明文 code），接口仍返回成功；OTP 保持 ACTIVE，用户可在冷却后重试。需要跨进程可靠投递时再替换为 outbox 实现（本期不做）。
- 冷却期内重复申请：不创建新 OTP、不发事件、接口仍返回 `200 { accepted: true }`。
- 并发重置：同一 code 两个请求同时提交，`consume` 条件更新只有一个返回 true，另一个收到 `CONSOLE.PASSWORD_RESET_INVALID_CODE`。
- 用户重置过程中被停用：`findActiveUserById` 返回 undefined，按无效码处理，不修改凭据。
- 同一用户同时申请邮箱与手机重置：两条 OTP 的 `channel + target` 不同，互不作废；任一渠道重置成功后按 `userId` 作废其余 ACTIVE 重置码。

## 10. 测试计划

- `packages/console/test`：
  - OTP：email 渠道生成高熵令牌、sms 渠道生成 6 位数字码；issue 落库只含摘要（不出现明文 code）、事件载荷含明文 code 与正确 `channel`/`target`/`realm`；冷却期不重发；新申请作废旧码；verify 对错误码/过期/已消费/跨 realm/跨 purpose/渠道或目标不匹配返回 undefined；连续错误 5 次后锁定并置 REVOKED；consume 并发仅一次成功；无监听器/监听器抛错不导致 issue 抛错。
  - PasswordReset：email 与 phone 两种申请路径；未知邮箱/手机号静默成功且不发事件；同时提供或都不提供标识报校验错误；有效验证码重置后 `passwordChangeRequired=false`、`expiresAt` 清空、全部会话撤销、审计写入且不含 code；新旧密码相同返回 `PASSWORD_UNCHANGED`；用户停用/并发消费返回通用无效码。
  - 注册/建用户：email/phone 规范化与重复冲突。
- `packages/portal/test` 与 `packages/admin/test`：
  - 两个 public endpoint 的 email 与 phone 成功/失败语义；用 `domainEvents.subscribe(IDENTITY_OTP_SEND_EVENT, ...)` 捕获事件并用其中 code 完成重置；旧会话失效、新密码可登录、旧密码不可登录；
  - 邮箱码用 phone 入参提交失败、手机码用 email 入参提交失败；Portal 码在 Admin 端点失败、Admin 码在 Portal 端点失败；
  - 停用用户/无联系方式用户/未知标识的 forgot 响应与正常用户一致且不发事件。
- Schema：`pnpm schema:test` 覆盖新日期版本三方言与 `latest/`/CLI 模板一致性；`pnpm typecheck`、`pnpm test`、`pnpm lint:arch`、`git diff --check`。

## 11. 文档同步

- `schemas/database/README.md`：表清单加入 `cm_otp`，记录 `2026-12-25_01-identity-otp` 与升级前清理重复邮箱/手机号的步骤。
- `packages/console/README.md`、`packages/portal/README.md`、`packages/admin/README.md`：补充 OTP/忘记密码接口与事件说明。
- `CHANGELOG.md`：记录新增接口、事件契约、schemaVersion 5。
