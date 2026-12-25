# 忘记密码 / OTP 验证设计

- 日期：2026-12-25
- 状态：设计待确认
- 范围：`@comlino/base`、`@comlino/core`（config）、`@comlino/console`（identity 公共能力）、`@comlino/portal`（identity 专属实现）、`@comlino/admin`（identity 专属实现）、默认库 schema
- 不在范围内：Pactor 页面/UI（由各自系统单独实现）、真实邮件/短信发送实现、数据库 outbox 投递器、新的 `SESSION_RESTRICTIONS` 强制拦截

## 1. 目标与已确认决策

实现通用的 OTP 验证码能力，以及基于它的忘记密码、注册验证与联系方式绑定后端链路，只交付接口、服务、仓储与实体表层面：

1. 新建**单张** OTP 表 `cm_otp`，带 `realm`、`channel` 字段区分身份域和发送渠道，并保存 `purpose`、有效期、状态、尝试次数等必要字段。
2. **分层职责**：`@comlino/console` 只提供基础公共能力（实体、仓储、通用 `OtpService`、通用重置模板与端口、通用绑定模板与端口、身份基础能力）；`@comlino/portal` 与 `@comlino/admin` 分别提供各自的专属实现（realm 仓储、realm 服务、注册策略、端点与装配）。
3. 提供**独立的、通用的** `OtpService`：发送验证码（`sendOtp`）、查询验证码（`queryOtp`）、校验（`verifyOtp`）、消费（`consumeOtp` / `verifyAndConsumeOtp`）、作废（`revokeActive`）。业务模块只调用这些方法，不直接操作 OTP 表。
4. OTP 发送通过现有进程内事件总线 `domainEvents`（`CordisEventBus` + `DomainEvent<T>`）解耦；框架只发布事件，不做真实邮件/短信下发，由外部扩展监听事件实现。
5. **配置端开关** `security.otp.enabled` 控制注册/绑定的验证码校验是否开启（默认 `false`，保持现有行为）：
   - 开启时，Portal 通过邮箱或手机号注册必须提供有效验证码；
   - 开启时，通过用户名注册（不提供联系方式）后，Portal/Admin 用户各自通过 `contact` 接口完成邮箱绑定与手机号绑定；
   - 密码重置始终需要验证码，不受该开关影响。
6. 支持**两种找回渠道**：`email`（发送带验证码的重置链接）与 `sms`（发送 6 位短验证码）；两者共用同一套通用 `PasswordResetService`、`cm_otp` 表与重置接口。
7. `adm_user` 与 `ptl_user` 两张用户表新增手机号字段 `phone_normalized`。
8. 重置页只要求“新密码 + 确认新密码”；服务端重置接口只接收 `code + newPassword + 身份标识（email 或 phone）`，**不需要旧密码**。
9. 仅提供 Portal 与 Admin 的 public/authenticated HTTP endpoint，不新增页面或 UI 模块。

设计约定：邮箱与手机号在 `adm_user` / `ptl_user` 上增加非空唯一约束（可空列，三种方言都允许多个 NULL）；升级已有库前需先清理重复的 `email_normalized` / `phone_normalized`。

## 2. 分层结构与总体流程

```text
@comlino/base
  └─ IDENTITY_OTP_SEND_EVENT / IdentityOtpSendPayload 事件契约

@comlino/console（基础公共能力，不含 realm 专属策略）
  ├─ OtpEntity(cm_otp) ── OtpRepository ── OtpService（发送/查询/校验/消费，发 domainEvents）
  ├─ PasswordResetService + PasswordResetTarget 端口（通用重置模板）
  ├─ ContactBindingService + ContactBindingTarget 端口（通用绑定模板）
  └─ IdentityService 基础扩展（phone、账号标识规范化、SafeUser 字段、基础 register）
            │ ctx.identity、ctx.identityOtp

@comlino/portal（Portal 专属实现）              @comlino/admin（Admin 专属实现）
  ├─ PortalRegistrationService + Repository       ├─ （无自助注册，继续拒绝注册）
  ├─ PortalContactBindingService + Repository     ├─ AdminContactBindingService + Repository
  ├─ PortalPasswordResetService + Repository      ├─ AdminPasswordResetService + Repository
  └─ 端点：register/otp、register、               └─ 端点：contact/otp、contact/bind、
     contact/otp、contact/bind、                     password/forgot、password/reset
     password/forgot、password/reset

外部扩展 listener（框架外，按 channel 发邮件或短信）
        ▲ domainEvents: 'identity.otp.send'
```

## 3. 事件契约（`@comlino/base`）

新增 `packages/base/src/identity-events.ts` 并从 `packages/base/src/index.ts` 导出。外部扩展的 peer 依赖是 `@comlino/base` / `@comlino/core` / `@comlino/service`，不依赖 `@comlino/console`，因此契约放 base。

```ts
export const IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'

export type IdentityOtpRealm = 'portal' | 'admin'
export type IdentityOtpChannel = 'email' | 'sms'
export type IdentityOtpPurpose = 'password_reset' | 'register' | 'bind_email' | 'bind_phone'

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

扩展监听示例（框架外实现）：

```ts
const bus = ctx.get('domainEvents') as EventBus
const dispose = bus.subscribe<IdentityOtpSendPayload>(
  IDENTITY_OTP_SEND_EVENT,
  async (event) => {
    const { channel, target, code, purpose } = event.payload
    if (channel === 'email') {
      const link = `${appBaseUrl}/reset-password?email=${encodeURIComponent(target)}&code=${encodeURIComponent(code)}`
      await mailer.send({ to: target, subject: subjectFor(purpose), html: bodyFor(purpose, link) })
    } else {
      await sms.send({ to: target, text: `您的验证码为 ${code}，15 分钟内有效。` })
    }
  },
  'my-notification-extension'
)
```

约定：监听器不得记录 `code`；组件卸载时调用返回的 disposer。密码重置的邮箱链接同时携带 `email` 与 `code`；注册验证/绑定验证的邮件或短信只需要发送验证码本身，由调用方 UI 引导用户回填。

## 4. 数据模型与迁移

### 4.1 `cm_otp`（共享表，实体 `OtpEntity`）

文件：`packages/console/src/identity/domain/entity/otp.entity.ts`，`@Entity({ tableName: 'cm_otp' })`，主键前缀 `otp`。

| 列 | 类型 | 约束/说明 |
|---|---|---|
| `otp_id` | varchar(32) | PK，`createEntityId`，前缀 `otp` |
| `application_id` | varchar(64) | 非空，作用域隔离 |
| `realm` | varchar(16) | 非空，`portal` / `admin` |
| `purpose` | varchar(32) | 非空，`password_reset` / `register` / `bind_email` / `bind_phone` |
| `channel` | varchar(16) | 非空，`email` / `sms` |
| `target` | varchar(256) | 非空，规范化邮箱或手机号 |
| `user_id` | varchar(32) | 可空：`register` 用途在用户创建前发送，其余用途绑定用户 |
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
- `packages/console/src/identity/domain/constant/identity.constants.ts` 增加 `PHONE` 校验与 `normalizeEmail` / `normalizePhone` / `normalizeUsername` 纯函数（作为 console 基础能力导出，供各 realm 与 OTP 服务共用）：手机号去空白与连字符、保留可选前导 `+` 后匹配 `^\+?[0-9]{5,20}$`；邮箱 trim + 小写后匹配现有 `EMAIL`。
- `IdentityService.register` 与 `AdminUserService.createUser` 的输入增加 `phone?: string`；`SafeUser` 增加 `phone?: string` 与 `contactBindingRequired: boolean`（见 5.4）。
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

### 4.4 配置项 `security.otp`

在 `packages/core/src/config/load.ts` 的 `ApplicationConfig.security` 与 `packages/core/src/config/application.schema.ts`、`schemas/config/application.schema.json`（镜像）中新增可选对象 `otp`：

```yaml
security:
  otp:
    enabled: false            # 是否开启注册/绑定的验证码校验；默认 false
    ttlSeconds: 900           # 验证码有效期，默认 900（15 分钟）
    resendIntervalSeconds: 60 # 同一目标重发冷却，默认 60
    maxAttempts: 5            # 校验失败上限，默认 5
```

- `security.otp` 整体可选；字段均有默认值，现有配置不修改也合法。
- `console` 的 identity 组件读取 `config.config.security?.otp` 创建 `OtpService`（TTL、冷却、尝试上限），并把 `enabled` 传给 `IdentityService`（用于 `contactBindingRequired` 计算）。
- Portal/Admin 组件各自读取 `enabled` 传给专属服务（`PortalRegistrationService`、`PortalContactBindingService`、`AdminContactBindingService`）。
- `security.otp.enabled` 只影响注册与联系方式绑定的校验要求；忘记密码始终需要验证码。
- 同步更新 `packages/core/test/config.test.ts` 的配置解析与校验用例。

## 5. 公共能力（`@comlino/console`）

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

### 5.2 `OtpService`（`packages/console/src/identity/service/otp.service.ts`）——通用验证码服务

依赖：`DatabaseService`、`TokenService`、`EventBus`、`OtpRepository`；选项：`applicationId`、`realm`、`ttlMs`（来自 `security.otp.ttlSeconds`，默认 900000）、`resendIntervalMs`（默认 60000）、`maxAttempts`（默认 5）、`onDeliveryError?`（默认写日志，日志中不得包含明文 `code`）。

由 console identity 组件通过 `ctx.provide('identityOtp', otp)` 暴露，Portal/Admin 专属服务与扩展可直接注入使用。通用方法：

| 方法 | 说明 |
|---|---|
| `sendOtp(input: { purpose, channel, target, userId?, correlationId? }): Promise<SendOtpResult>` | 校验并规范化 `target`（`email` 走 `normalizeEmail`，`sms` 走 `normalizePhone`）；查冷却；事务内作废旧 ACTIVE 记录、生成并落库新摘要；提交后发布 `identity.otp.send` 事件。返回 `{ issued: false, reason: 'throttled' }` 或 `{ issued: true, otpId, expiresAt }`。**不返回明文 code**。 |
| `queryOtp(filter: { realm?, purpose, channel, target }): Promise<OtpSummary \| undefined>` | 查询当前 ACTIVE 验证码的非敏感元数据：`otpId / realm / purpose / channel / target / status / attempts / expiresAt / createdAt`，不返回明文或 `codeHash`。 |
| `verifyOtp(input: { realm?, purpose, channel, target, code }): Promise<VerifiedOtp \| undefined>` | 按 `(realm, purpose, channel, target)` 取最新 ACTIVE 记录；校验未过期且 `attempts < maxAttempts`；用 `tokens.verifyToken(code, record.codeHash)` 常量时间比对；不匹配时 `incrementAttempts`，达到上限 `markRevoked`；通过返回 `{ otpId, userId, target, expiresAt }`。校验失败计数会立即持久化（不放在调用方事务内）。 |
| `consumeOtp(otpId: string): Promise<boolean>` | 委托 `markConsumed` 条件更新，在调用方事务内保证并发只成功一次。 |
| `verifyAndConsumeOtp(input): Promise<VerifiedOtp \| undefined>` | 便捷组合：先 `verifyOtp`，通过后在事务内 `consumeOtp`；消费返回 false（并发）时返回 `undefined`。 |
| `revokeActive(input: { realm?, purpose, channel?, target?, userId? }): Promise<number>` | 作废匹配的 ACTIVE 记录（重置成功、绑定成功等场景）。 |

验证码格式按渠道区分：

- `channel = 'email'`：高熵链接令牌，`tokens.createToken(ttlMs)` 生成（32 字节 base64url，约 43 字符）。
- `channel = 'sms'`：6 位数字短码，`crypto.randomInt(0, 1_000_000)` 左侧补零到 6 位；CSPRNG，无模偏差。

发送流程细节：

1. 查 `findActiveByTarget({ realm, purpose, channel, target })`；若存在 `created_at + resendIntervalMs > now` 的 ACTIVE 记录，返回 `{ issued: false, reason: 'throttled' }`，不写库、不发事件。
2. 事务内：`revokeActiveByTarget` 作废旧 ACTIVE 记录 → 按渠道生成 code → `insert` 新记录（`status: 'ACTIVE'`、`codeHash`、`expiresAt`、`attempts: 0`、`userId` 可空）。
3. 事务提交后发布 `identity.otp.send` 事件；`listenerCount(IDENTITY_OTP_SEND_EVENT) === 0` 时记录 warn。
4. 发布失败：`publish` 被 `try/catch` 包裹，失败时调用 `onDeliveryError` 记录错误（不含 `code`）并返回成功；OTP 记录保持 ACTIVE，用户可在冷却后重试。当前不使用 outbox 重试。

### 5.3 通用流程模板与端口（console）

**`PasswordResetService`**（`packages/console/src/identity/service/password-reset.service.ts`）——realm 无关的忘记密码流程模板：

```ts
export interface PasswordResetTarget {
  findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined>
  findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined>
  findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined>
  /** 更新密码哈希、清 expiresAt、passwordChangeRequired=false、撤销该用户全部会话 */
  applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void>
}
```

依赖与选项：`applicationId`、`realm`、`otp: OtpService`、`target: PasswordResetTarget`、`passwords: PasswordHasher`、`db: DatabaseService`、`onAudit?`。

- `requestReset({ email? | phone?, ip?, userAgent? })`：恰好一个标识；规范化校验；按渠道调用 `target.findActiveUserByEmail` / `findActiveUserByPhone`；找不到则静默返回；`otp.sendOtp({ purpose: 'password_reset', channel, target, userId, correlationId })`（节流同样静默）；发出时写审计 `PASSWORD_RESET_REQUESTED`（含 `userId`、`channel`、`ip`、`userAgent`，不含 code）。
- `resetPassword({ email? | phone?, code, newPassword })`：恰好一个标识；校验密码长度 8–128；`otp.verifyOtp({ realm, purpose: 'password_reset', channel, target, code })`（事务外，失败计数持久化），失败抛 `BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })`；`target.findActiveUserById(otp.userId)` 确认用户仍 ACTIVE 并拿到旧哈希；新旧密码相同抛 `PASSWORD_UNCHANGED`；哈希新密码；事务内 `otp.consumeOtp(otp.otpId)`（false 抛无效码）→ `target.applyPasswordReset` → `otp.revokeActive({ realm, purpose: 'password_reset', userId })` → 审计 `PASSWORD_RESET_COMPLETED`。不创建会话，不自动登录。

**`ContactBindingService`**（`packages/console/src/identity/service/contact-binding.service.ts`）——realm 无关的联系方式绑定流程模板：

```ts
export interface ContactBindingTarget {
  /** 当前用户的 ACTIVE 记录及已绑定联系方式 */
  findActiveUserById(userId: string): Promise<{ userId: string; email?: string; phone?: string } | undefined>
  /** 目标是否已被除 userId 外的用户占用（邮箱或手机号） */
  isContactTaken(input: { channel: 'email' | 'sms'; target: string; userId: string }): Promise<boolean>
  /** 更新用户对应联系方式字段 */
  updateContact(input: { userId: string; channel: 'email' | 'sms'; target: string }): Promise<void>
}
```

依赖与选项：`applicationId`、`realm`、`otp: OtpService`、`target: ContactBindingTarget`、`verificationEnabled`、`db: DatabaseService`、`onAudit?`。

- `sendCode(principal, input: { email? | phone? })`：恰好一个标识，规范化校验；`channel`、`purpose = bind_email | bind_phone`；若被他人占用抛 `ConflictError`；已是本人联系方式直接返回 `{ accepted: true }` 不发；否则 `otp.sendOtp({ purpose, channel, target, userId: principal.id })`；审计 `CONTACT_OTP_SENT`（含 `channel`、`purpose`、`userId`，不含 code）。
- `bind(principal, input: { email? | phone?, code? })`：
  - 恰好一个标识，规范化校验；占用冲突检查同上；当前用户不存在抛 `NotFoundError`。
  - `verificationEnabled === true`：`code` 必填，缺失抛 `BusinessError(ConsoleCodes.OTP_REQUIRED, { field: 'code' })`；先 `otp.verifyOtp({ realm, purpose: bind_*, channel, target, code })`（事务外），失败抛 `BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })`。
  - `verificationEnabled === false`：`code` 可省略；若提供则同样校验，省略则直接更新。
  - 事务内：走了校验则 `otp.consumeOtp(verified.otpId)`（false 抛 `OTP_INVALID`）；`target.updateContact({ userId, channel, target })`；审计 `EMAIL_BOUND` / `PHONE_BOUND`。唯一约束冲突回滚并映射 `ConflictError`。
  - 返回 `{ bound: true }`。

### 5.4 `IdentityService` 基础扩展（console）

**账号标识规则**（登录接口路径与字段不变）：`usernameNormalized` 是用户名/邮箱/手机号共用的唯一登录标识，现有 `login({ username, password })` 的 `username` 字段可直接传用户名、邮箱或手机号。登录侧对输入按 `normalizeUsername` 小写化，并在输入符合手机号格式时同样尝试 `normalizePhone` 归一化，与注册时的规范化值保持一致。

`RegistrationInput` 扩展为：

```ts
export interface RegistrationInput {
  username?: string
  password: string
  displayName?: string
  email?: string
  phone?: string
  locale?: string
  timezone?: string
}
```

`IdentityService.register` 保持**基础创建能力**（不感知 OTP/验证码策略，由 Portal 注册服务在调用前完成验证并在外层事务内消费验证码）：

1. `username`、`email`、`phone` 至少提供一个；`email` 与 `phone` 单次注册最多提供一个（校验为 `ValidationError`）。
2. `username` 提供时：校验 `USERNAME`，`usernameNormalized = normalizeUsername(username)` 作为账号标识；`email`/`phone`（若提供）作为联系方式保存。
3. `username` 未提供时：必须提供 `email` 或 `phone` 之一，规范化后同时作为账号标识（写入 `usernameNormalized`，长度上限 128）和对应联系方式（`emailNormalized`/`phoneNormalized`）；`displayName` 缺省取账号标识。
4. 唯一冲突检查：注册前检查 `usernameNormalized`、`emailNormalized`、`phoneNormalized` 是否已存在，冲突抛 `ConflictError`（字段 `username`/`email`/`phone`），数据库唯一约束兜底并发。
5. 事务内创建用户与密码凭据；`onUserReady`（个人/单租户 provisioning）保持现状。
6. `toSafeUser` 增加 `phone: user.phoneNormalized` 与 `contactBindingRequired: verificationEnabled === true && (!user.emailNormalized || !user.phoneNormalized)`；`IdentityService` 选项增加 `verificationEnabled?: boolean`（identity 组件从 `security.otp.enabled` 传入）。
7. `AdminUserService.createUser` 输入与 schema 增加 `phone`；Admin 创建用户不要求验证码（管理员操作）。

## 6. Realm 专属实现

### 6.1 Portal（`packages/portal`）

- `src/identity/repository/portal-password-reset.repository.ts` → `PortalPasswordResetRepository implements PasswordResetTarget`，用 `db.boundaryRepository(PortalUserEntity, { applicationId })`、`PortalCredentialEntity`、`PortalSessionEntity`（会话仓储沿用 IdentityService 的 `{}` 作用域 + `userId` 过滤）实现：按 `emailNormalized` / `phoneNormalized` 找 ACTIVE 用户及 ACTIVE 密码凭据；按 `userId` 找用户与凭据哈希；重置时更新 `ptl_credential.secret_hash`、`expires_at = null`，`ptl_user.password_change_required = false`，撤销该用户全部未撤销 `ptl_session`。
- `src/identity/service/portal-password-reset.service.ts` → `PortalPasswordResetService`：构造通用 `PasswordResetService`（`realm: 'portal'`，注入上面的 repository），暴露 `requestReset` / `resetPassword`。
- `src/identity/repository/portal-contact-binding.repository.ts` → `PortalContactBindingRepository implements ContactBindingTarget`，基于 `ptl_user` 实现三个方法（占用检查覆盖 `emailNormalized` / `phoneNormalized` 且排除本人；更新对应列）。
- `src/identity/service/portal-contact-binding.service.ts` → `PortalContactBindingService`：构造通用 `ContactBindingService`（`realm: 'portal'`，`verificationEnabled` 来自配置），暴露 `sendCode` / `bind`。
- `src/identity/repository/portal-registration.repository.ts` → `PortalRegistrationRepository`：基于 `ptl_user` 做注册标识占用检查（`isEmailTaken` / `isPhoneTaken`）与注册所需查询。
- `src/identity/service/portal-registration.service.ts` → `PortalRegistrationService`（Portal 自助注册专属策略）：
  - `requestOtp({ email? | phone? })`：恰好一个标识，规范化校验；标识已被 ACTIVE portal 用户占用抛 `ConflictError`；调用 `otp.sendOtp({ purpose: 'register', channel, target })`（`userId` 为空）；节流仍返回成功；审计 `REGISTER_OTP_SENT`（不含 code）。
  - `register(input: RegistrationInput & { code?: string })`：
    - 规则见 5.4；结构化校验（标识数量、格式）在调用 `identity.register` 前完成。
    - `verificationEnabled === true` 且提供 `email`/`phone` 时：`code` 必填（缺失抛 `OTP_REQUIRED`）；用规范化后的 `target` 调 `otp.verifyOtp({ realm: 'portal', purpose: 'register', channel, target, code })`（事务外），失败抛 `OTP_INVALID`。
    - 在 `db.transaction` 内先 `otp.consumeOtp(verified.otpId)`（false 抛 `OTP_INVALID`），再调用 `identity.register(input)`；任一失败整体回滚（含 OTP 消费与用户创建）。
    - `verificationEnabled === false`：忽略 `code`，直接 `identity.register(input)`。
    - 仅用户名注册：不需要 code，创建后 `contactBindingRequired=true`，由 UI 引导调用 contact 接口绑定邮箱/手机号。
- 端点（7.1–7.6）。

### 6.2 Admin（`packages/admin`）

- `src/identity/repository/admin-password-reset.repository.ts` → `AdminPasswordResetRepository implements PasswordResetTarget`，基于 `adm_user` / `adm_credential` / `adm_session`，逻辑与 Portal 对应但只使用 Admin 实体。
- `src/identity/service/admin-password-reset.service.ts` → `AdminPasswordResetService`：构造通用 `PasswordResetService`（`realm: 'admin'`）；Admin 专属规则（仅 ACTIVE admin 用户、审计归属等）在本服务/仓储中实现。
- `src/identity/repository/admin-contact-binding.repository.ts` → `AdminContactBindingRepository implements ContactBindingTarget`，基于 `adm_user`（Admin profile 绑定邮箱/手机号）。
- `src/identity/service/admin-contact-binding.service.ts` → `AdminContactBindingService`：构造通用 `ContactBindingService`（`realm: 'admin'`，`verificationEnabled` 来自配置）。
- Admin 不提供自助注册，继续保留 `refuse-registration` 端点；`AdminUserService.createUser` 仅增加 `phone` 支持。

### 6.3 组件装配

`packages/console/src/identity/component.ts`：

- `inject` 增加 `'domainEvents'`；
- 读取 `config.config.security?.otp`；
- 创建 `OtpService` 并 `ctx.provide('identityOtp', otp)`；
- 创建 `IdentityService` 时传入 `verificationEnabled: otpConfig.enabled`；
- `declare module 'cordis'` 增加 `identityOtp: OtpService`；
- 不提供 `identityContacts`（绑定服务由各 realm 构造自己的实例）。

`packages/console/src/identity/index.ts` 与 `packages/console/src/index.ts` 导出：`OtpEntity`、`OtpRepository`、`OtpService`、`PasswordResetService`、`PasswordResetTarget`、`ContactBindingService`、`ContactBindingTarget`、`normalizeEmail`、`normalizePhone`、`normalizeUsername` 及相关类型。

`packages/portal/src/component.ts` 的 `portal.endpoints` 注入增加 `'identityOtp'`；在 `apply` 中构造 `PortalPasswordResetRepository` / `PortalPasswordResetService`、`PortalContactBindingRepository` / `PortalContactBindingService`、`PortalRegistrationRepository` / `PortalRegistrationService`，传入 `registerIdentityEndpoints` 的 `{ passwordReset, contactBinding, registration }` 选项。

`packages/admin/src/component.ts` 的 `admin.endpoints` 注入增加 `'identityOtp'`；在 `apply` 中构造 `AdminPasswordResetRepository` / `AdminPasswordResetService`、`AdminContactBindingRepository` / `AdminContactBindingService`，传入 `registerIdentityEndpoints` 的 `{ passwordReset, contactBinding }` 选项。

## 7. HTTP 接口契约

Portal 与 Admin 各自是独立进程/身份域。除注册相关端点仅 Portal 提供（Admin 已拒绝自助注册）外，其余路径两个 realm 各自注册。

### 7.1 发送注册验证码 `POST /api/auth/register/otp`（仅 Portal）

- Route id：`identity.auth.register.otp`；`access: { type: 'public' }`。
- 请求：`{ "email": "string (可选, maxLength 256)", "phone": "string (可选, maxLength 32)" }`，必须且只能提供一个。
- 行为：`PortalRegistrationService.requestOtp`，发出 `purpose = register` 的验证码；标识已被 ACTIVE 用户占用返回 `409` 冲突；冷却期内重复请求仍返回成功。
- 响应：`200 { success: true, code: 'OK', data: { accepted: true }, requestId }`。

### 7.2 注册 `POST /api/auth/register`（仅 Portal）

- Route id：`identity.auth.register`；`access: { type: 'public' }`；成功状态 `201`。
- 请求 schema（`additionalProperties: false`）：

  ```json
  {
    "username": "string (可选, minLength 3)",
    "email": "string (可选, maxLength 256)",
    "phone": "string (可选, maxLength 32)",
    "code": "string (可选, minLength 6, maxLength 128)",
    "password": "string (required, minLength 8)",
    "displayName": "string (可选)",
    "locale": "string (可选)",
    "timezone": "string (可选)"
  }
  ```

- 行为与校验规则见 6.1；开启验证码校验且提供 `email`/`phone` 时缺少 `code` 返回 `400 CONSOLE.OTP_REQUIRED`，验证码错误返回 `400 CONSOLE.OTP_INVALID`；标识/联系方式冲突返回 `409`；`email` 与 `phone` 同时提供返回 `400` 校验错误。
- 响应：`201`，`data` 为 `SafeUser`（含 `phone`、`contactBindingRequired`）。

### 7.3 发送绑定验证码 `POST /api/auth/contact/otp`

- Route id：`identity.auth.contact.otp`；`access: { type: 'authenticated' }`。
- 请求：`{ "email": "string (可选, maxLength 256)", "phone": "string (可选, maxLength 32)" }`，必须且只能提供一个。
- 行为：本 realm 的 `ContactBindingService.sendCode(principal, { email | phone })`，发出 `purpose = bind_email | bind_phone` 的验证码；已被他人占用返回 `409`；已是本人联系方式或冷却期内仍返回成功。
- 响应：`200 { success: true, code: 'OK', data: { accepted: true }, requestId }`。

### 7.4 提交绑定 `POST /api/auth/contact/bind`

- Route id：`identity.auth.contact.bind`；`access: { type: 'authenticated' }`。
- 请求 schema（`additionalProperties: false`）：

  ```json
  {
    "email": "string (可选, maxLength 256)",
    "phone": "string (可选, maxLength 32)",
    "code": "string (可选, minLength 6, maxLength 128)"
  }
  ```

  `email` 与 `phone` 必须且只能提供一个；开启验证码校验时 `code` 必填。
- 行为：本 realm 的 `ContactBindingService.bind(principal, { email | phone, code })`。
- 响应：`200 { success: true, code: 'OK', data: { bound: true }, requestId }`。
- 失败：缺少 `code`（开启校验时）`400 CONSOLE.OTP_REQUIRED`；验证码无效/过期/超限 `400 CONSOLE.OTP_INVALID`；被他人占用 `409`。

### 7.5 申请重置 `POST /api/auth/password/forgot`

- Route id：`identity.auth.password.forgot`；`access: { type: 'public' }`；标签 `identity/auth`。
- 请求 schema（`additionalProperties: false`）：`email`（可选，maxLength 256）与 `phone`（可选，maxLength 32）**必须且只能提供一个**。
- 响应：成功统一 `200 { success: true, code: 'OK', data: { accepted: true }, requestId }`；未知标识、停用用户、未绑定联系方式、冷却期内重复申请都返回同样结果；标识格式非法返回 400 校验错误。

### 7.6 提交重置 `POST /api/auth/password/reset`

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

  `email` 与 `phone` 必须且只能提供一个，与申请时使用的渠道一致；邮箱链接携带 `email` + `code`，手机短信场景由调用方 UI 引导用户填写手机号与 6 位验证码。
- 响应：成功 `200 { success: true, code: 'OK', data: { reset: true }, requestId }`。
- 失败：
  - 验证码无效/过期/已使用/尝试次数超限/标识或渠道不匹配/属于另一 realm：`400 CONSOLE.OTP_INVALID`；
  - 新密码过短/过长：`400` 参数校验错误（字段 `newPassword`）；
  - 新密码与旧密码相同：`422 CONSOLE.PASSWORD_UNCHANGED`。

端点文件：

- Portal：`packages/portal/src/identity/endpoint/` 下新增 `request-registration-otp.endpoint.ts`、`request-contact-otp.endpoint.ts`、`bind-contact.endpoint.ts`、`request-password-reset.endpoint.ts`、`reset-password-by-code.endpoint.ts`，改造 `create-registration.endpoint.ts`，统一在 `register-identity-endpoints.ts` 注册。
- Admin：`packages/admin/src/identity/endpoint/` 下新增 `request-contact-otp.endpoint.ts`、`bind-contact.endpoint.ts`、`request-password-reset.endpoint.ts`、`reset-password-by-code.endpoint.ts`，在 `register-identity-endpoints.ts` 注册。
- 请求/响应 schema 放到各自 `identity/domain/request/identity.schema.ts`。

## 8. 错误码、消息与审计

- `packages/console/src/shared/domain/constant/console.constants.ts`：
  - `ConsoleCodes` 新增：
    - `OTP_REQUIRED: { httpStatus: 400, messageKey: 'console.otpRequired' }`
    - `OTP_INVALID: { httpStatus: 400, messageKey: 'console.otpInvalid' }`
  - `CONSOLE_MESSAGES` 增加：
    - zh-CN：`"请先完成验证码校验"`、`"验证码无效或已过期"`
    - en-US：`"Verification code is required"`、`"The verification code is invalid or has expired"`
- `IdentityAuditEvent['action']` 联合类型新增 `PASSWORD_RESET_REQUESTED`、`PASSWORD_RESET_COMPLETED`、`REGISTER_OTP_SENT`、`CONTACT_OTP_SENT`、`EMAIL_BOUND`、`PHONE_BOUND`（保留现有 `PASSWORD_RESET` 供管理员重置使用）；`channel` 作为可选字段加入事件。
- 审计事件与记录只包含 `userId` / `actorId` / `targetId` / `channel` / `purpose` / `ip` / `userAgent`，**不包含验证码明文**；也不记录验证码摘要。
- Portal/Admin 组件的 `onAudit` 回调统一把上述事件写入 `AuditService.record`（`resource: 'identity.auth'`，`scopeKey: 'system'`，`actorId`/`targetId` 取事件中的 `userId`）。

## 9. 安全属性

- 防账号枚举：忘记密码 `forgot` 对存在/不存在/停用/节流一律返回相同成功响应；`reset` 对不存在的目标、过期、已消费、错误码、尝试超限、跨 realm 的请求返回同一个错误码与消息。
- 验证码存储：只存 `TokenService.digestToken(code)` 的 HMAC 摘要；明文只存在于内存与 `identity.otp.send` 事件载荷中。
- 短码防爆破：短信 6 位码按 `(realm, purpose, channel, target)` 定位记录后做常量时间摘要比对；失败累加 `attempts` 并立即持久化，达到 5 次将记录置 `REVOKED`；默认 15 分钟有效。
- 一次性与时效：`consumeOtp` 通过条件更新保证并发提交只有一次成功；新申请作废旧码；同一目标同一用途 60 秒冷却防止轰炸。
- 域隔离与用途隔离：`cm_otp` 虽为共享表，但 `verifyOtp`、`revokeActive` 等查询强制带 `applicationId + realm + purpose + channel + target`。注册码不能用于密码重置，重置码不能用于绑定；Portal 的验证码无法在 Admin 端点通过校验，反之亦然；邮箱码不能在手机号入参下通过校验。
- 绑定保护：`contact/otp` 与 `contact/bind` 必须登录（`authenticated`）；绑定邮箱/手机号前检查是否被其他用户占用（唯一约束兜底），开启校验时必须先通过验证码。
- 注册保护：开启校验时邮箱/手机号注册必须消费 `purpose = register` 的验证码；验证码消费与用户创建在同一事务中，创建失败会回滚消费。
- 会话处理：密码重置成功撤销该用户全部会话（包括旧 token/cookie），清 `passwordChangeRequired` 与密码 `expiresAt`；不自动登录。
- 敏感信息：事件、日志、审计、错误响应均不包含验证码；外部监听器需自行确保邮件/短信与链接地址安全（由调用方 UI 设置 `Referrer-Policy: no-referrer` 等）。

## 10. 失败与边界语义

- 事件无监听器：`OtpService` 记录 warn，OTP 记录照常保存，接口仍返回成功；由部署方负责安装发送扩展。
- 监听器抛错：`OtpService` 捕获并记录错误（不含明文 code），接口仍返回成功；OTP 保持 ACTIVE，用户可在冷却后重试。需要跨进程可靠投递时再替换为 outbox 实现（本期不做）。
- 冷却期内重复申请：不创建新 OTP、不发事件、接口仍返回成功（`forgot`/`register/otp`/`contact/otp` 统一 `{ accepted: true }`）。
- 并发重置/绑定/注册：同一 code 两个请求同时提交，`consumeOtp` 条件更新只有一个返回 true，另一个收到 `CONSOLE.OTP_INVALID`。
- 用户重置过程中被停用：`findActiveUserById` 返回 undefined，按无效码处理，不修改凭据。
- 同一用户同时申请邮箱与手机重置：两条 OTP 的 `channel + target` 不同，互不作废；任一渠道重置成功后按 `userId` 作废其余 ACTIVE 重置码。
- 配置开关 `security.otp.enabled = false`：注册与绑定不强制验证码，`/register/otp` 与 `/contact/otp` 仍可调用（供需要验证码的部署或扩展使用）；密码重置仍然强制验证码。
- `contactBindingRequired` 只是登录/资料响应中的提示字段，不新增 session restriction，不在 HTTP 层强制拦截其他请求；强制引导由调用方 UI 实现。

## 11. 测试计划

- `packages/console/test`：
  - OtpService：email 渠道生成高熵令牌、sms 渠道生成 6 位数字码；`sendOtp` 落库只含摘要（不出现明文 code）、事件载荷含明文 code 与正确 `purpose`/`channel`/`target`/`realm`；冷却期不重发；新申请作废旧码；`queryOtp` 返回非敏感元数据；`verifyOtp` 对错误码/过期/已消费/跨 realm/跨 purpose/渠道或目标不匹配返回 undefined；连续错误 5 次后锁定并置 REVOKED；`consumeOtp` 并发仅一次成功；`verifyAndConsumeOtp` 组合正确；无监听器/监听器抛错不导致 `sendOtp` 抛错。
  - 通用模板：`PasswordResetService` 用测试 target 验证两种渠道、未知标识静默、并发消费、审计；`ContactBindingService` 用测试 target 验证开启/关闭校验、冲突、错误码、审计。
  - IdentityService 基础：email/phone 规范化、账号标识规则（仅 username / 仅 email / 仅 phone）、唯一冲突、`contactBindingRequired` 计算、登录用邮箱/手机号。
  - 配置：`security.otp` 缺省值、非法值校验与 `applicationSchema`/`schemas/config/application.schema.json` 镜像一致。
- `packages/portal/test`：
  - `PortalRegistrationService` 与端点：开启校验时邮箱/手机号注册必须带有效 code（缺失/错误/过期/用途不符均失败，且消费与创建同事务回滚）；仅用户名注册无需 code 且 `contactBindingRequired=true`；关闭校验时原有注册行为保持；`register/otp` 对已占用标识报冲突；email/phone 同时提供报校验错误；邮箱/手机号作为账号标识可正常登录。
  - `PortalContactBindingService` 与端点：匿名访问返回 401；发送与绑定 email/phone 全流程；冲突、`OTP_REQUIRED`、`OTP_INVALID`；事件监听器捕获 code 后可完成绑定；绑定后 profile 字段更新。
  - `PortalPasswordResetService` 与端点：email/phone 两种重置；旧会话失效、新密码可登录；Portal 码在 Admin 端点失败。
- `packages/admin/test`：
  - `AdminContactBindingService` 与端点流程（匿名 401、绑定 email/phone、冲突、校验开关）；
  - `AdminPasswordResetService` 与端点流程（基于 `adm_*`、不触碰 `ptl_*`）；`AdminUserService` 创建带 `phone` 用户与唯一冲突。
- Schema：`pnpm schema:test` 覆盖新日期版本三方言与 `latest/`/CLI 模板一致性；`pnpm typecheck`、`pnpm test`、`pnpm lint:arch`、`git diff --check`。

## 12. 文档同步

- `schemas/database/README.md`：表清单加入 `cm_otp`，记录 `2026-12-25_01-identity-otp` 与升级前清理重复邮箱/手机号的步骤。
- `packages/core/README.md`：补充 `security.otp` 配置说明。
- `packages/console/README.md`、`packages/portal/README.md`、`packages/admin/README.md`：补充 OTP/注册验证/联系方式绑定/忘记密码接口、公共能力与 realm 专属实现说明、事件说明。
- `CHANGELOG.md`：记录新增接口、事件契约、配置项、schemaVersion 5。
