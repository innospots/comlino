# 忘记密码 / OTP 验证设计

- 日期：2026-12-25
- 状态：设计待确认
- 范围：`@comlino/base`、`@comlino/core`（config）、`@comlino/console`（identity 公共能力）、`@comlino/portal`（identity 专属实现）、`@comlino/admin`（identity 专属实现）、默认库 schema
- 不在范围内：Pactor 页面/UI（由各自系统单独实现）、真实邮件/短信发送实现、数据库 outbox 投递器、新的 `SESSION_RESTRICTIONS` 强制拦截

## 1. 目标与已确认决策

实现通用的 OTP 验证码能力，以及基于它的忘记密码、注册验证与联系方式绑定后端链路，只交付接口、服务、仓储与实体表层面：

1. 新建**单张** OTP 表 `cm_otp`，带 `realm`、`channel` 字段区分身份域和发送渠道，并保存 `purpose`、有效期、状态、尝试次数等必要字段。
2. **分层职责**：`@comlino/console` 只提供基础公共能力；`@comlino/portal` 与 `@comlino/admin` 分别提供各自的专属实现（realm 仓储、realm 服务、注册策略、端点与装配）。
3. **服务按功能拆分、保持单一职责**：发送、查询、校验/消费、密码重置申请、密码重置确认、绑定验证码发送、绑定确认、基础注册、realm 注册等各自独立成小服务，不把多个功能堆进一个大 service，也不新增“按模块命名但什么都做”的 service。
4. 提供**独立的通用 OTP 服务组**（`OtpSendService` / `OtpQueryService` / `OtpVerifyService`），覆盖发送、查询、校验、消费、作废；业务模块只调用这些方法，不直接操作 OTP 表。
5. OTP 发送通过现有进程内事件总线 `domainEvents`（`CordisEventBus` + `DomainEvent<T>`）解耦；框架只发布事件，不做真实邮件/短信下发，由外部扩展监听事件实现。
6. **配置端开关** `security.otp.enabled` 控制注册/绑定的验证码校验是否开启（默认 `false`，保持现有行为）：
   - 开启时，Portal 通过邮箱或手机号注册必须提供有效验证码；
   - 开启时，通过用户名注册（不提供联系方式）后，Portal/Admin 用户各自通过 `contact` 接口完成邮箱绑定与手机号绑定；
   - 密码重置始终需要验证码，不受该开关影响。
7. 支持**两种找回渠道**：`email`（发送带验证码的重置链接）与 `sms`（发送 6 位短验证码）；两者共用同一套通用重置服务、`cm_otp` 表与重置接口。
8. `adm_user` 与 `ptl_user` 两张用户表新增手机号字段 `phone_normalized`。
9. 重置页只要求“新密码 + 确认新密码”；服务端重置接口只接收 `code + newPassword + 身份标识（email 或 phone）`，**不需要旧密码**。
10. 仅提供 Portal 与 Admin 的 public/authenticated HTTP endpoint，不新增页面或 UI 模块。

设计约定：邮箱与手机号在 `adm_user` / `ptl_user` 上增加非空唯一约束（可空列，三种方言都允许多个 NULL）；升级已有库前需先清理重复的 `email_normalized` / `phone_normalized`。

## 2. 分层结构与总体流程

```text
@comlino/base
  └─ IDENTITY_OTP_SEND_EVENT / IdentityOtpSendPayload 事件契约

@comlino/console（基础公共能力，不含 realm 专属策略）
  ├─ OtpEntity(cm_otp) ── OtpRepository
  ├─ OTP 通用服务组：
  │    OtpSendService（发送 + 冷却 + 发布事件）
  │    OtpQueryService（查询非敏感元数据）
  │    OtpVerifyService（校验 + 消费 + 作废 + 尝试锁）
  ├─ IdentityRegistrationService + safe-user.mapper（基础注册与账号标识规则）
  ├─ 重置模板：PasswordResetRequestService + PasswordResetRequestTarget 端口
  │            PasswordResetConfirmService + PasswordResetConfirmTarget 端口
  ├─ 绑定模板：ContactCodeService + ContactBindingTarget 端口
  │            ContactBindService + ContactBindingTarget 端口
  └─ IdentityService（保留基础身份能力；register 委托给 IdentityRegistrationService）
            │ ctx.identity、ctx.identityOtpSender、ctx.identityOtpQuery、ctx.identityOtpVerify

@comlino/portal（Portal 专属实现）              @comlino/admin（Admin 专属实现）
  ├─ PortalRegistrationOtpService                  ├─ AdminContactCodeService
  ├─ PortalRegistrationService                     ├─ AdminContactBindService
  ├─ PortalContactCodeService                      ├─ AdminPasswordResetRequestService
  ├─ PortalContactBindService                      └─ AdminPasswordResetConfirmService
  ├─ PortalPasswordResetRequestService
  ├─ PortalPasswordResetConfirmService
  └─ 端点：register/otp、register、contact/otp、  └─ 端点：contact/otp、contact/bind、
     contact/bind、password/forgot、password/reset    password/forgot、password/reset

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

- `packages/console/src/identity/domain/entity/user.entity.ts` 的 `UserBase` 新增 `phoneNormalized?: string`，由 `AdminUserEntity`（`adm_user`）和 `PortalUserEntity`（`ptl_user`）继承。
- 两张用户实体各新增两个唯一约束：
  - `@Unique({ properties: ['applicationId', 'emailNormalized'] })`
  - `@Unique({ properties: ['applicationId', 'phoneNormalized'] })`
- `packages/console/src/identity/domain/constant/identity.constants.ts` 增加 `PHONE`、`normalizeEmail` / `normalizePhone` / `normalizeUsername` / `parseContactIdentifier` 纯函数（console 基础能力导出，供各 realm 与 OTP 服务共用）。
- `IdentityRegistrationService` 与 `AdminUserService.createUser` 的输入增加 `phone?: string`；`SafeUser` 增加 `phone?: string` 与 `contactBindingRequired: boolean`（由 `safe-user.mapper` 计算）。
- 请求 schema 在注册/建用户请求中增加 `phone: { type: 'string', maxLength: 32 }`。
- `PortalBootstrapUser.mobile` / `AdminBootstrapUser.mobile` 本期不接线，保持现状。

### 4.3 迁移版本

新增 `schemas/database/versions/2026-12-25_01-identity-otp/`（`schemaVersion: 5`，`fromSchemaVersion: 4`，`toSchemaVersion: 5`，`breaking: false`）：

- 三方言 `upgrade.sql`：
  1. `adm_user`、`ptl_user` 增加 `phone_normalized varchar(64) null`；
  2. 新建 `cm_otp` 及 3 组索引；
  3. `adm_user`、`ptl_user` 增加 `(application_id, email_normalized)` 和 `(application_id, phone_normalized)` 唯一索引。
- `manifest.json` 与 `versions/index.json` 由 `pnpm schema:generate` 维护；`schemas/database/README.md` 补充 `cm_otp` 与升级前清理重复邮箱/手机号的步骤。
- 同步刷新 `schemas/database/latest/` 与 `packages/cli/templates/database/`，通过 `pnpm schema:test`。

### 4.4 配置项 `security.otp`

在 `packages/core/src/config/load.ts`、`application.schema.ts` 与镜像 `schemas/config/application.schema.json` 中新增可选对象 `otp`：

```yaml
security:
  otp:
    enabled: false            # 是否开启注册/绑定的验证码校验；默认 false
    ttlSeconds: 900           # 验证码有效期，默认 900（15 分钟）
    resendIntervalSeconds: 60 # 同一目标重发冷却，默认 60
    maxAttempts: 5            # 校验失败上限，默认 5
```

- `security.otp` 整体可选；字段均有默认值。
- console identity 组件读取该配置：创建 OTP 服务组（TTL、冷却、尝试上限），并把 `enabled` 传给 `IdentityService`（`contactBindingRequired` 计算）。注册本身不感知开关，开关由 Portal 注册服务读取；Portal/Admin 组件读取 `enabled` 传给各 realm 服务。
- `security.otp.enabled` 只影响注册与联系方式绑定的校验要求；忘记密码始终需要验证码。

## 5. 公共能力（`@comlino/console`）

### 5.1 `OtpRepository`（`packages/console/src/identity/repository/otp.repository.ts`）

封装 `db.boundaryRepository(OtpEntity, { applicationId })`：

- `insert(input: NewOtpRecord): Promise<OtpEntity>`
- `findActiveByTarget(filter: { realm, purpose, channel, target }): Promise<OtpEntity | undefined>`（按 `created_at desc` 取最新 ACTIVE）
- `revokeActiveByTarget(filter): Promise<number>`
- `revokeActiveByUser(filter: { realm, purpose, userId }): Promise<number>`
- `markConsumed(otpId, now): Promise<boolean>`：条件更新 `where otp_id = ? and status = 'ACTIVE'` → `CONSUMED`，返回是否影响行数 > 0
- `incrementAttempts(otpId): Promise<number>`
- `markRevoked(otpId): Promise<void>`

### 5.2 OTP 通用服务组（按功能拆分）

三个小服务共享 `OtpRepository` 与配置，均通过 Cordis 单独提供：

**`OtpSendService`**（`service/otp-send.service.ts`，`ctx.identityOtpSender`）
- 依赖：`DatabaseService`、`TokenService`、`EventBus`、`OtpRepository`
- 选项：`applicationId`、`realm`、`ttlMs?`（默认 900000）、`resendIntervalMs?`（默认 60000）、`onDeliveryError?`
- 方法：`sendOtp(input: { purpose, channel, target, userId?, correlationId? }): Promise<SendOtpResult>`
  1. 规范化 `target`（`email` → `normalizeEmail`，`sms` → `normalizePhone`）。
  2. 冷却：同 `(realm, purpose, channel, target)` 存在 `created_at + resendIntervalMs > now` 的 ACTIVE 记录时返回 `{ issued: false, reason: 'throttled' }`，不写库不发事件。
  3. 生成验证码：`email` 用 `tokens.createToken(ttlMs)` 高熵令牌；`sms` 用 `crypto.randomInt(0, 1_000_000)` 左补零 6 位；都以 `tokens.digestToken(code)` 作为 `codeHash`。
  4. 事务内作废旧 ACTIVE 记录并插入新记录；提交后发布 `identity.otp.send` 事件并返回 `{ issued: true, otpId, expiresAt }`（不返回明文 code）。
  5. 无监听器记录 warn；`publish` 失败捕获并调用 `onDeliveryError`（不含 code），接口语义保持成功，OTP 保持 ACTIVE。
- 不承担查询/校验/消费职责。

**`OtpQueryService`**（`service/otp-query.service.ts`，`ctx.identityOtpQuery`）
- 依赖：`DatabaseService`、`OtpRepository`；选项：`applicationId`、`realm`
- 方法：`queryOtp(filter: { realm?, purpose, channel, target }): Promise<OtpSummary | undefined>`：返回 `otpId / realm / purpose / channel / target / status / attempts / expiresAt / createdAt`，不返回明文或 `codeHash`。

**`OtpVerifyService`**（`service/otp-verify.service.ts`，`ctx.identityOtpVerify`）
- 依赖：`DatabaseService`、`TokenService`、`OtpRepository`；选项：`applicationId`、`realm`、`maxAttempts?`（默认 5）
- 方法：
  - `verifyOtp({ realm?, purpose, channel, target, code }): Promise<VerifiedOtp | undefined>`：按 `(realm, purpose, channel, target)` 取最新 ACTIVE；未过期且 attempts < max；`tokens.verifyToken(code, codeHash)` 常量时间比对；失败时 `incrementAttempts` 并立即持久化，达到上限 `markRevoked`；通过返回 `{ otpId, userId?, target, expiresAt }`。
  - `consumeOtp(otpId): Promise<boolean>`：条件更新，供调用方在事务内使用。
  - `verifyAndConsumeOtp(input)`：便捷组合（先校验，再事务内消费）。
  - `revokeActive({ realm?, purpose, channel?, target?, userId? }): Promise<number>`。

### 5.3 注册与身份基础能力

**`safe-user.mapper.ts`**（`identity/domain/mapper/safe-user.mapper.ts`）：纯函数 `toSafeUser(user, { verificationEnabled }): SafeUser`，映射 `id/username/displayName/email/phone/status/locale/timezone/lastLoginAt/passwordChangeRequired/contactBindingRequired`；`contactBindingRequired = verificationEnabled && (!email || !phone)`。`SafeUser` / `SafeUserProfile` 类型移到 `identity/domain/types/safe-user.types.ts`，由 identity 导出。

**`IdentityRegistrationService`**（`service/identity-registration.service.ts`）：基础创建能力（不感知 OTP 策略）：
- 选项：`applicationId`、`realm`、`entities: { user, credential }`、`passwords: PasswordHasher`、`onAudit?`
- `register(input: RegistrationInput, options?: { passwordChangeRequired?: boolean }): Promise<SafeUser>`：
  1. `username`、`email`、`phone` 至少提供一个；`email` 与 `phone` 单次注册最多提供一个。
  2. `username` 提供时校验 `USERNAME` 并以 `normalizeUsername` 为账号标识；未提供时取规范化后的 `email` 或 `phone` 作为账号标识（写入 `usernameNormalized`，长度上限 128）并同时写入对应联系方式列。
  3. 唯一冲突检查 `usernameNormalized / emailNormalized / phoneNormalized` → `ConflictError` 字段对应；数据库唯一约束兜底并发。
  4. 事务内创建用户与密码凭据；写 `REGISTER` 审计；返回 `toSafeUser`。

**`IdentityService` 只做最小改动、不新增功能块**：
- 构造选项增加 `verificationEnabled?: boolean`；内部持有 `IdentityRegistrationService`（或由组件注入）。
- `register(input, options)` 改为委托 `registration.register(...)`，随后 `await this.options.onUserReady?.(created)`，保持既有调用方（`AdminUserService`、测试、Portal 注册服务）兼容。
- `login` 支持邮箱/手机号作为 `username` 入参：通过纯函数 `loginIdentifiers(input)`（在 `identity.constants.ts`，返回 `normalizeUsername` + 可选的 `normalizePhone` / 邮箱规范化候选，去重）依次查找用户；凭据查询使用 `user.usernameNormalized` 作为 identifier。
- `me` / `toSafeUser` 改用 `toSafeUser` mapper。
- 其它现有方法（logout/changePassword/admin resetPassword/listUsers/sessions 等）不变。

### 5.4 通用重置模板（按功能拆分）

**`PasswordResetRequestService`**（`service/password-reset-request.service.ts`）：
- 端口 `PasswordResetRequestTarget { findActiveUserByEmail(email), findActiveUserByPhone(phone) }`
- 选项：`applicationId`、`realm`、`sender: OtpSendService`、`target`、`onAudit?`
- `requestReset({ email? | phone?, ip?, userAgent? })`：恰好一个标识（`parseContactIdentifier`）；目标用户不存在静默返回；`sender.sendOtp({ purpose: 'password_reset', channel, target, userId })`；节流静默；发出时审计 `PASSWORD_RESET_REQUESTED`（含 `userId`、`channel`、`ip`、`userAgent`，不含 code）。

**`PasswordResetConfirmService`**（`service/password-reset-confirm.service.ts`）：
- 端口 `PasswordResetConfirmTarget { findActiveUserById(userId) → { userId, passwordHash } | undefined; applyPasswordReset({ userId, passwordHash }) }`
- 选项：`applicationId`、`realm`、`verifier: OtpVerifyService`、`target`、`passwords: PasswordHasher`、`db`、`onAudit?`
- `resetPassword({ email? | phone?, code, newPassword })`：恰好一个标识；密码 8–128；`verifier.verifyOtp({ realm, purpose: 'password_reset', channel, target, code })`（事务外，失败计数持久化），失败抛 `CONSOLE.OTP_INVALID`；用户 ACTIVE；新旧密码相同抛 `PASSWORD_UNCHANGED`；哈希新密码；事务内 `verifier.consumeOtp`（false 抛 `OTP_INVALID`）→ `target.applyPasswordReset` → `verifier.revokeActive({ realm, purpose: 'password_reset', userId })` → 审计 `PASSWORD_RESET_COMPLETED`。不自动登录。

### 5.5 通用联系方式绑定模板（按功能拆分）

**`ContactCodeService`**（`service/contact-code.service.ts`）：
- 端口 `ContactBindingTarget { findActiveUserById(userId) → { userId, email?, phone? } | undefined; isContactTaken({ channel, target, userId }); updateContact({ userId, channel, target }) }`
- 选项：`applicationId`、`realm`、`sender: OtpSendService`、`target`、`onAudit?`
- `sendCode(principal, { email? | phone? })`：恰好一个标识；用户不存在 `NotFoundError`；目标已被他人占用 `ConflictError`；已是本人联系方式返回 `{ accepted: true }` 不发；否则 `sender.sendOtp({ purpose: bind_email | bind_phone, channel, target, userId: principal.id })`；发出时审计 `CONTACT_OTP_SENT`。

**`ContactBindService`**（`service/contact-bind.service.ts`）：
- 选项：`applicationId`、`realm`、`verifier: OtpVerifyService`、`target: ContactBindingTarget`、`verificationEnabled`、`db`、`onAudit?`
- `bind(principal, { email? | phone?, code? })`：恰好一个标识；占用冲突检查；`verificationEnabled=true` 时 `code` 必填（缺失 `CONSOLE.OTP_REQUIRED`），`verifier.verifyOtp` 失败 `CONSOLE.OTP_INVALID`；`false` 时省略 code 直接更新，提供 code 则校验；事务内（若校验过）`verifier.consumeOtp`（false 抛 `OTP_INVALID`）→ `target.updateContact` → 审计 `EMAIL_BOUND` / `PHONE_BOUND`；返回 `{ bound: true }`。

## 6. Realm 专属实现

### 6.1 Portal（`packages/portal`）

仓储：

- `src/identity/repository/portal-registration.repository.ts` → `PortalRegistrationRepository`：基于 `ptl_user` 的标识占用检查（`isIdentifierTaken`）。
- `src/identity/repository/portal-contact-binding.repository.ts` → `PortalContactBindingRepository implements ContactBindingTarget`（`ptl_user`，占用检查排除本人并覆盖所有用户以匹配唯一约束，更新邮箱/手机号列）。
- `src/identity/repository/portal-password-reset.repository.ts` → `PortalPasswordResetRepository implements PasswordResetRequestTarget, PasswordResetConfirmTarget`（`ptl_user/ptl_credential/ptl_session`；按 `emailNormalized` / `phoneNormalized` 找 ACTIVE 用户与 ACTIVE 密码凭据；重置时更新 `secretHash`、`expiresAt = null`、`passwordChangeRequired = false`、撤销全部未撤销 `ptl_session`）。

服务（每个只负责一个功能，薄封装 console 模板或 Portal 注册策略）：

- `src/identity/service/portal-registration-otp.service.ts` → `PortalRegistrationOtpService`：`requestOtp({ email? | phone? })`：精确一个标识；占用则 `ConflictError`；`sender.sendOtp({ purpose: 'register', channel, target })`（`userId` 为空）；发出时审计 `REGISTER_OTP_SENT`。
- `src/identity/service/portal-registration.service.ts` → `PortalRegistrationService`：`register(input)`：开启校验且提供 email/phone 时缺失 code 抛 `OTP_REQUIRED`，`verifier.verifyOtp({ realm: 'portal', purpose: 'register', channel, target, code })` 失败抛 `OTP_INVALID`；事务内 `verifier.consumeOtp` 成功（false 抛 `OTP_INVALID`）后调用 `identity.register(input)`，失败整体回滚；未开启校验时忽略 code 直接 `identity.register(input)`；仅用户名注册无需 code，`contactBindingRequired=true`。
- `src/identity/service/portal-contact-code.service.ts` → `PortalContactCodeService`：构造通用 `ContactCodeService`（`realm: 'portal'`，注入 Portal 仓储），暴露 `sendCode`。
- `src/identity/service/portal-contact-bind.service.ts` → `PortalContactBindService`：构造通用 `ContactBindService`（`realm: 'portal'`，`verificationEnabled` 来自配置），暴露 `bind`。
- `src/identity/service/portal-password-reset-request.service.ts` → `PortalPasswordResetRequestService`：构造通用 `PasswordResetRequestService`（`realm: 'portal'`），暴露 `requestReset`。
- `src/identity/service/portal-password-reset-confirm.service.ts` → `PortalPasswordResetConfirmService`：构造通用 `PasswordResetConfirmService`（`realm: 'portal'`），暴露 `resetPassword`。

### 6.2 Admin（`packages/admin`）

仓储：

- `src/identity/repository/admin-contact-binding.repository.ts` → `AdminContactBindingRepository implements ContactBindingTarget`（`adm_user`）。
- `src/identity/repository/admin-password-reset.repository.ts` → `AdminPasswordResetRepository implements PasswordResetRequestTarget, PasswordResetConfirmTarget`（`adm_user/adm_credential/adm_session`）。

服务：

- `src/identity/service/admin-contact-code.service.ts` → `AdminContactCodeService`（通用 `ContactCodeService`，`realm: 'admin'`）。
- `src/identity/service/admin-contact-bind.service.ts` → `AdminContactBindService`（通用 `ContactBindService`，`realm: 'admin'`）。
- `src/identity/service/admin-password-reset-request.service.ts` → `AdminPasswordResetRequestService`（通用 `PasswordResetRequestService`，`realm: 'admin'`）。
- `src/identity/service/admin-password-reset-confirm.service.ts` → `AdminPasswordResetConfirmService`（通用 `PasswordResetConfirmService`，`realm: 'admin'`）。
- Admin 不提供自助注册，继续保留 `refuse-registration`；`AdminUserService.createUser` 仅增加 `phone` 支持。

### 6.3 组件装配

`packages/console/src/identity/component.ts`：

- `inject` 增加 `'domainEvents'`；
- 读取 `config.config.security?.otp`；
- 创建 `OtpSendService` / `OtpQueryService` / `OtpVerifyService` 并分别 `ctx.provide('identityOtpSender' | 'identityOtpQuery' | 'identityOtpVerify', ...)`；
- 构造 `IdentityRegistrationService` 并注入 `IdentityService`；`IdentityService` 选项增加 `verificationEnabled: otpConfig?.enabled === true`；
- `declare module 'cordis'` 增加三个 OTP 服务的 key；组件 `provides` 包含 `identity` 与三个 OTP 服务；
- 不提供绑定/重置服务（由各 realm 构造自己的实例）。

`@comlino/console` 导出：`OtpEntity`、`OtpRepository`、`OtpSendService`、`OtpQueryService`、`OtpVerifyService`、`IdentityRegistrationService`、`PasswordResetRequestService`、`PasswordResetConfirmService`、`ContactCodeService`、`ContactBindService`、各 Target 端口类型、`toSafeUser`、规范化/解析 helper、`identityServiceContext`。

`packages/portal/src/component.ts` 的 `portal.endpoints` 注入增加 `'identityOtpSender'`、`'identityOtpVerify'`；`apply` 中构造 6 个 Portal 服务并传入 `registerIdentityEndpoints` 选项 `{ passwordResetRequest, passwordResetConfirm, contactCode, contactBind, registrationOtp, registration }`。

`packages/admin/src/component.ts` 的 `admin.endpoints` 注入增加 `'identityOtpSender'`、`'identityOtpVerify'`；`apply` 中构造 4 个 Admin 服务并传入 `registerIdentityEndpoints` 选项 `{ passwordResetRequest, passwordResetConfirm, contactCode, contactBind }`。

## 7. HTTP 接口契约

Portal 与 Admin 各自是独立进程/身份域。除注册相关端点仅 Portal 提供外，其余路径两个 realm 各自注册。

### 7.1 发送注册验证码 `POST /api/auth/register/otp`（仅 Portal）

- Route id：`identity.auth.register.otp`；`access: { type: 'public' }`。
- 请求：`{ email? | phone? }`（必须且只能提供一个，`email` maxLength 256，`phone` maxLength 32）。
- 行为：`PortalRegistrationOtpService.requestOtp`；已被 ACTIVE 用户占用返回 `409`；冷却期内重复请求仍返回成功。
- 响应：`200 { success: true, code: 'OK', data: { accepted: true }, requestId }`。

### 7.2 注册 `POST /api/auth/register`（仅 Portal）

- Route id：`identity.auth.register`；`access: { type: 'public' }`；成功状态 `201`。
- 请求 schema（`additionalProperties: false`）：`username?(minLength 3)`、`email?(maxLength 256)`、`phone?(maxLength 32)`、`code?(minLength 6, maxLength 128)`、`password(required, minLength 8)`、`displayName?`、`locale?`、`timezone?`。
- 行为见 5.3 与 6.1；开启校验且提供 email/phone 时缺 code 返回 `400 CONSOLE.OTP_REQUIRED`，错误 code 返回 `400 CONSOLE.OTP_INVALID`；冲突 `409`；email 与 phone 同时提供 `400`。
- 响应：`201`，`data` 为 `SafeUser`。

### 7.3 发送绑定验证码 `POST /api/auth/contact/otp`

- Route id：`identity.auth.contact.otp`；`access: { type: 'authenticated' }`。
- 请求：`{ email? | phone? }` 恰好一个。
- 行为：`ContactCodeService.sendCode`；被他人占用 `409`；已是本人联系方式或冷却期内返回成功。
- 响应：`200 { success: true, code: 'OK', data: { accepted: true }, requestId }`。

### 7.4 提交绑定 `POST /api/auth/contact/bind`

- Route id：`identity.auth.contact.bind`；`access: { type: 'authenticated' }`。
- 请求 schema：`{ email? | phone? (恰好一个), code?(minLength 6, maxLength 128) }`；开启校验时 `code` 必填。
- 响应：`200 { success: true, code: 'OK', data: { bound: true }, requestId }`。
- 失败：`400 CONSOLE.OTP_REQUIRED` / `400 CONSOLE.OTP_INVALID` / `409`。

### 7.5 申请重置 `POST /api/auth/password/forgot`

- Route id：`identity.auth.password.forgot`；`access: { type: 'public' }`。
- 请求：`{ email? | phone? }` 恰好一个。
- 响应：统一 `200 { success: true, code: 'OK', data: { accepted: true }, requestId }`；未知标识/停用用户/未绑定联系方式/冷却都相同；标识格式非法 400。

### 7.6 提交重置 `POST /api/auth/password/reset`

- Route id：`identity.auth.password.reset`；`access: { type: 'public' }`。
- 请求 schema：`{ email? | phone? (恰好一个), code(required, minLength 6, maxLength 128), newPassword(required, minLength 8, maxLength 128) }`。
- 响应：`200 { success: true, code: 'OK', data: { reset: true }, requestId }`。
- 失败：无效/过期/已用/超限/标识或渠道不匹配/跨 realm：`400 CONSOLE.OTP_INVALID`；新密码长度非法：`400` 校验错误（`newPassword`）；新旧密码相同：`422 CONSOLE.PASSWORD_UNCHANGED`。

端点文件：

- Portal：`packages/portal/src/identity/endpoint/` 下 `request-registration-otp.endpoint.ts`、`create-registration.endpoint.ts`（改造）、`request-contact-otp.endpoint.ts`、`bind-contact.endpoint.ts`、`request-password-reset.endpoint.ts`、`reset-password-by-code.endpoint.ts`，统一在 `register-identity-endpoints.ts` 注册。
- Admin：`packages/admin/src/identity/endpoint/` 下 `request-contact-otp.endpoint.ts`、`bind-contact.endpoint.ts`、`request-password-reset.endpoint.ts`、`reset-password-by-code.endpoint.ts`，在 `register-identity-endpoints.ts` 注册。
- 请求/响应 schema 放到各自 `identity/domain/request/identity.schema.ts`。

## 8. 错误码、消息与审计

- `ConsoleCodes` 新增：`OTP_REQUIRED`（400，`console.otpRequired`）、`OTP_INVALID`（400，`console.otpInvalid`）。
- `CONSOLE_MESSAGES` 增加 zh-CN `"请先完成验证码校验"` / `"验证码无效或已过期"`，en-US `"Verification code is required"` / `"The verification code is invalid or has expired"`。
- `IdentityAuditEvent['action']` 增加 `PASSWORD_RESET_REQUESTED`、`PASSWORD_RESET_COMPLETED`、`REGISTER_OTP_SENT`、`CONTACT_OTP_SENT`、`EMAIL_BOUND`、`PHONE_BOUND`（保留现有 `PASSWORD_RESET`）；增加可选 `channel` 字段。
- 审计只记录 `userId` / `actorId` / `targetId` / `channel` / `purpose` / `ip` / `userAgent`，**不包含验证码明文或摘要**。
- Portal/Admin 组件的 `onAudit` 回调统一写 `AuditService.record`（`resource: 'identity.auth'`，`scopeKey: 'system'`）。

## 9. 安全属性

- 防账号枚举：`forgot` 对存在/不存在/停用/节流一律相同成功响应；`reset` 对无效/过期/已消费/超限/跨 realm 返回同一错误码与消息。
- 验证码存储：只存 `TokenService.digestToken(code)` 的 HMAC 摘要；明文只存在于内存与事件载荷中。
- 短码防爆破：按 `(realm, purpose, channel, target)` 定位后常量时间比对；失败累加 `attempts` 并立即持久化，达到上限置 `REVOKED`；默认 15 分钟有效。
- 一次性与时效：`consumeOtp` 条件更新保证并发只成功一次；新申请作废旧码；同一目标同一用途 60 秒冷却。
- 域隔离与用途隔离：`applicationId + realm + purpose + channel + target` 全量过滤；Portal/Admin 互不通过；邮箱/手机号与用途不匹配不通过。
- 绑定保护：`contact` 端点必须登录；绑定前检查占用；开启校验时必须通过验证码。
- 注册保护：开启校验时邮箱/手机号注册必须消费 `purpose = register` 验证码；消费与用户创建同事务，创建失败回滚消费。
- 重置成功撤销该用户全部会话、清 `passwordChangeRequired` 与凭据 `expiresAt`；不自动登录。
- 事件、日志、审计、错误响应均不含验证码；外部监听器不得记录 code，调用方 UI 设置 `Referrer-Policy: no-referrer`。

## 10. 失败与边界语义

- 事件无监听器/监听器抛错：`OtpSendService` 记录 warn/error（不含 code），不使发送接口失败；OTP 保持 ACTIVE 可重试；本期不做 outbox。
- 冷却期内重复申请：不创建 OTP、不发事件、接口仍返回成功。
- 并发重置/绑定/注册：同一 code 只有一次 `consumeOtp` 成功，其余收到 `CONSOLE.OTP_INVALID`。
- 用户重置过程中被停用：按无效码处理，不修改凭据。
- 同一用户同时申请邮箱与手机重置：两条 OTP 的 `channel + target` 不同，互不作废；任一渠道重置成功后按 `userId` 作废其余 ACTIVE 重置码。
- `security.otp.enabled=false`：注册与绑定不强制验证码，`/register/otp`、`/contact/otp` 仍可调用；密码重置仍强制验证码。
- `contactBindingRequired` 只是提示字段，不新增 session restriction，强制引导由调用方 UI 实现。

## 11. 测试计划

- `packages/console/test`：
  - `OtpSendService`：email/sms 编码、落库仅摘要、事件载荷、冷却、作废旧码、无监听器/监听器抛错不导致抛错。
  - `OtpQueryService`：仅返回非敏感元数据。
  - `OtpVerifyService`：错误/过期/跨 realm/跨 purpose/渠道或目标不匹配；连续错误锁定并置 REVOKED；consume 并发仅一次成功；verifyAndConsume / revokeActive。
  - `IdentityRegistrationService` + `IdentityService` 基础：邮箱/手机/用户名账号标识规则、唯一冲突、登录归一化、`contactBindingRequired`；`Login` 委托不影响 `onUserReady`。
  - `PasswordResetRequestService` / `PasswordResetConfirmService`：双渠道、未知标识静默、事务消费、撤销会话/更新密码调用、审计无 code。
  - `ContactCodeService` / `ContactBindService`：开关开启/关闭、冲突、`OTP_REQUIRED`、`OTP_INVALID`、审计。
  - 配置：`security.otp` 缺省/非法值与 JSON schema 镜像一致。
- `packages/portal/test`：
  - 注册 OTP 与注册（邮箱/手机带 code、用户名不带 code、开关关闭行为、冲突、事务回滚、账号标识可登录）。
  - 绑定发送/绑定（匿名 401、开关开启/关闭、冲突、事件捕获 code 可完成绑定）。
  - 密码重置 email/phone 两渠道、旧会话失效、新密码可登录、Portal code 无法在 Admin 使用。
- `packages/admin/test`：
  - 绑定与密码重置全流程（基于 `adm_*`）；匿名 401；`AdminUserService` 创建带 `phone` 用户与唯一冲突。
- Schema：`pnpm schema:test`；`pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm lint:arch`、`git diff --check`。

## 12. 文档同步

- `schemas/database/README.md`：表清单加入 `cm_otp`，记录 `2026-12-25_01-identity-otp` 与升级前清理重复邮箱/手机号步骤。
- `packages/core/README.md`：补充 `security.otp` 配置说明。
- `packages/console/README.md`、`packages/portal/README.md`、`packages/admin/README.md`：补充 OTP 服务组、模板/端口、realm 专属服务与端点、事件说明。
- `CHANGELOG.md`：记录新增接口、事件契约、配置项、schemaVersion 5。
