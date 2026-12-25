# Identity OTP / 忘记密码实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Comlino 中实现按功能拆分的通用 OTP 服务组、可配置的注册与联系方式绑定校验，以及基于邮箱或手机号的忘记密码重置；console 只提供基础公共能力，portal 与 admin 各自提供专属实现。

**Architecture:** `@comlino/base` 定义 `identity.otp.send` 事件契约；`@comlino/console` 提供 `OtpEntity`/`OtpRepository`、三个按功能拆分的 OTP 服务（`OtpSendService` / `OtpQueryService` / `OtpVerifyService`）、`IdentityRegistrationService` 与 `safe-user.mapper`、按功能拆分的重置模板（`PasswordResetRequestService` / `PasswordResetConfirmService`）和绑定模板（`ContactCodeService` / `ContactBindService`，通过 Target 端口解耦 realm）；`@comlino/portal` 与 `@comlino/admin` 各自提供仓储、小粒度专属服务、端点与组件装配。OTP 发送只通过现有进程内 `domainEvents` 发布事件，真实邮件/短信由外部扩展监听实现。

**Tech Stack:** TypeScript (ESM, NodeNext, `.js` 相对导入)、Cordis、MikroORM、Vitest、`@comlino/core` config/database/security/events、默认库三方言 schema 版本管理。

**Spec:** `docs/superpowers/specs/2026-12-25-identity-password-reset-design.md`

**服务拆分原则：** 每个 service 只承担一个功能；发送/查询/校验分离；密码重置申请与确认分离；绑定验证码发送与绑定确认分离；基础注册从 `IdentityService` 拆到 `IdentityRegistrationService`；realm 服务只做薄封装或 realm 注册策略，不合并成一个大 service。

---

## 文件清单

新建（console）：

- `packages/base/src/identity-events.ts`
- `packages/console/src/identity/domain/entity/otp.entity.ts`
- `packages/console/src/identity/domain/types/safe-user.types.ts`
- `packages/console/src/identity/domain/mapper/safe-user.mapper.ts`
- `packages/console/src/identity/repository/otp.repository.ts`
- `packages/console/src/identity/service/identity-service-context.ts`
- `packages/console/src/identity/service/otp-send.service.ts`（`OtpSendService`）
- `packages/console/src/identity/service/otp-query.service.ts`（`OtpQueryService`）
- `packages/console/src/identity/service/otp-verify.service.ts`（`OtpVerifyService`）
- `packages/console/src/identity/service/identity-registration.service.ts`（`IdentityRegistrationService`）
- `packages/console/src/identity/service/password-reset-request.service.ts`（`PasswordResetRequestService`）
- `packages/console/src/identity/service/password-reset-confirm.service.ts`（`PasswordResetConfirmService`）
- `packages/console/src/identity/service/contact-code.service.ts`（`ContactCodeService`）
- `packages/console/src/identity/service/contact-bind.service.ts`（`ContactBindService`）

新建（portal）：

- `packages/portal/src/identity/repository/{portal-registration.repository.ts,portal-contact-binding.repository.ts,portal-password-reset.repository.ts}`
- `packages/portal/src/identity/service/portal-registration-otp.service.ts`（`PortalRegistrationOtpService`）
- `packages/portal/src/identity/service/portal-registration.service.ts`（`PortalRegistrationService`）
- `packages/portal/src/identity/service/portal-contact-code.service.ts`（`PortalContactCodeService`）
- `packages/portal/src/identity/service/portal-contact-bind.service.ts`（`PortalContactBindService`）
- `packages/portal/src/identity/service/portal-password-reset-request.service.ts`（`PortalPasswordResetRequestService`）
- `packages/portal/src/identity/service/portal-password-reset-confirm.service.ts`（`PortalPasswordResetConfirmService`）
- `packages/portal/src/identity/endpoint/request-registration-otp.endpoint.ts`、`request-contact-otp.endpoint.ts`、`bind-contact.endpoint.ts`、`request-password-reset.endpoint.ts`、`reset-password-by-code.endpoint.ts`

新建（admin）：

- `packages/admin/src/identity/repository/{admin-contact-binding.repository.ts,admin-password-reset.repository.ts}`
- `packages/admin/src/identity/service/{admin-contact-code,admin-contact-bind,admin-password-reset-request,admin-password-reset-confirm}.service.ts`
- `packages/admin/src/identity/endpoint/{request-contact-otp,bind-contact,request-password-reset,reset-password-by-code}.endpoint.ts`

新建（schema/tests）：`schemas/database/versions/2026-12-25_01-identity-otp/**` 及各任务列出测试文件。

修改：

- `packages/base/src/index.ts`
- `packages/core/src/config/{load.ts,application.schema.ts}`、`schemas/config/application.schema.json`、`packages/core/test/config.test.ts`
- `packages/console/src/identity/domain/entity/{user.entity.ts,portal-user.entity.ts,index.ts}`、`packages/admin/src/identity/domain/entity/admin-user.entity.ts`
- `packages/console/src/identity/domain/constant/identity.constants.ts`、`packages/console/src/shared/domain/constant/console.constants.ts`
- `packages/console/src/identity/service/identity.service.ts`（仅最小改动）、`packages/console/src/identity/component.ts`、`packages/console/src/identity/index.ts`、`packages/console/src/index.ts`、`packages/console/src/preset.ts`
- `packages/portal/src/identity/domain/request/identity.schema.ts`、`packages/portal/src/identity/endpoint/{create-registration.endpoint.ts,register-identity-endpoints.ts}`、`packages/portal/src/component.ts`
- `packages/admin/src/identity/service/admin-user.service.ts`、`packages/admin/src/identity/domain/request/identity.schema.ts`、`packages/admin/src/identity/endpoint/register-identity-endpoints.ts`、`packages/admin/src/component.ts`
- `schemas/database/README.md`、`tests/database-schema.test.ts`、各包 README、`CHANGELOG.md`

---

### Task 1: `@comlino/base` 定义 OTP 发送事件契约

**Files:**
- Create: `packages/base/src/identity-events.ts`
- Modify: `packages/base/src/index.ts`
- Test: `packages/base/test/identity-events.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/base/test/identity-events.test.ts
import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'

describe('identity OTP event contract', () => {
  it('exposes the stable event type and payload shape', () => {
    expect(IDENTITY_OTP_SEND_EVENT).toBe('identity.otp.send')
    const payload: IdentityOtpSendPayload = {
      otpId: 'otp_test',
      applicationId: 'app',
      realm: 'portal',
      purpose: 'register',
      channel: 'email',
      target: 'user@example.com',
      code: '123456',
      expiresAt: new Date(0)
    }
    expect(payload.channel).toBe('email')
    expect(payload.purpose).toBe('register')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/base/test/identity-events.test.ts`
Expected: FAIL，找不到导出 `IDENTITY_OTP_SEND_EVENT`。

- [ ] **Step 3: 实现契约并导出**

```ts
// packages/base/src/identity-events.ts
export const IDENTITY_OTP_SEND_EVENT = 'identity.otp.send'

export type IdentityOtpRealm = 'portal' | 'admin'
export type IdentityOtpChannel = 'email' | 'sms'
export type IdentityOtpPurpose = 'password_reset' | 'register' | 'bind_email' | 'bind_phone'

/** 验证码下发事件载荷；明文 code 只经事件交给外部下发监听器。 */
export interface IdentityOtpSendPayload {
  otpId: string
  applicationId: string
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  /** 规范化后的目标地址：邮箱或手机号 */
  target: string
  /** 明文验证码；监听器不得记录到日志 */
  code: string
  expiresAt: Date
}
```

在 `packages/base/src/index.ts` 追加 `export * from './identity-events.js'`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/base/test/identity-events.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/base/src/identity-events.ts packages/base/src/index.ts packages/base/test/identity-events.test.ts
git commit -m "feat(base): add identity OTP send event contract"
```

---

### Task 2: 配置项 `security.otp`

**Files:**
- Modify: `packages/core/src/config/load.ts`、`packages/core/src/config/application.schema.ts`、`schemas/config/application.schema.json`
- Test: `packages/core/test/config.test.ts`

- [ ] **Step 1: 写失败测试**

在 `packages/core/test/config.test.ts` 的 `describe('configuration', ...)` 内新增：

```ts
  it('validates optional security.otp settings', async () => {
    const root = await makeRoot()
    await writeFile(
      join(root, 'config', 'application.dev.yaml'),
      base.replace(
        '  masking: true',
        '  masking: true\n  otp:\n    enabled: true\n    ttlSeconds: 900\n    resendIntervalSeconds: 60\n    maxAttempts: 5'
      )
    )
    const config = await loadApplicationConfig({
      root,
      profile: 'dev',
      dataDir: join(root, 'data'),
      env: { ...process.env, COMLINO_MASTER_KEY: 'x' }
    })
    expect(config.security?.otp).toEqual({
      enabled: true,
      ttlSeconds: 900,
      resendIntervalSeconds: 60,
      maxAttempts: 5
    })

    const invalid = await makeRoot()
    await writeFile(
      join(invalid, 'config', 'application.dev.yaml'),
      base.replace('  masking: true', '  masking: true\n  otp:\n    maxAttempts: 0')
    )
    await expect(
      loadApplicationConfig({
        root: invalid,
        profile: 'dev',
        dataDir: join(invalid, 'data'),
        env: { ...process.env, COMLINO_MASTER_KEY: 'x' }
      })
    ).rejects.toThrow(/Invalid application configuration/)
  })
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/core/test/config.test.ts -t "security.otp"`
Expected: FAIL（schema 不允许 `otp`）。

- [ ] **Step 3: 更新配置类型与两份 schema**

`packages/core/src/config/load.ts` 的 `ApplicationConfig['security']` 增加：

```ts
    otp?: {
      enabled?: boolean
      ttlSeconds?: number
      resendIntervalSeconds?: number
      maxAttempts?: number
    }
```

`packages/core/src/config/application.schema.ts` 的 `properties.security.properties` 与 `schemas/config/application.schema.json` 同步加入：

```json
        "otp": {
          "type": "object",
          "properties": {
            "enabled": { "type": "boolean" },
            "ttlSeconds": { "type": "integer", "minimum": 60, "maximum": 3600 },
            "resendIntervalSeconds": { "type": "integer", "minimum": 0, "maximum": 600 },
            "maxAttempts": { "type": "integer", "minimum": 1, "maximum": 20 }
          },
          "additionalProperties": false
        },
```

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/core/test/config.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/config packages/core/test/config.test.ts schemas/config/application.schema.json
git commit -m "feat(core): add security.otp configuration schema"
```

---

### Task 3: OTP 实体、用户手机号字段与唯一约束

**Files:**
- Create: `packages/console/src/identity/domain/entity/otp.entity.ts`
- Modify: `packages/console/src/identity/domain/entity/{user.entity.ts,portal-user.entity.ts,index.ts}`、`packages/admin/src/identity/domain/entity/admin-user.entity.ts`、`packages/console/src/preset.ts`
- Test: `packages/console/test/otp-entity.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/otp-entity.test.ts
import { describe, expect, it } from 'vitest'
import { createOrm, type EntityClassLike } from '@comlino/core/database'
import { consoleEntities } from '@comlino/console'
import { adminRealmEntities } from '@comlino/admin'
import { portalRealmEntities } from '@comlino/portal'

describe('OTP and user contact schema metadata', () => {
  it('declares cm_otp and phone_normalized on both realm user tables', async () => {
    const capabilities = { workspace: true, project: true }
    const orm = await createOrm({
      database: {
        driver: 'sqlite',
        connection: { filename: ':memory:' },
        options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
      },
      entities: [
        ...consoleEntities('admin', adminRealmEntities, capabilities),
        ...consoleEntities('portal', portalRealmEntities, capabilities)
      ] as EntityClassLike[],
      memory: true
    })
    const tables = [...orm.getMetadata().getAll().values()]
    const otp = tables.find((table) => table.tableName === 'cm_otp')
    expect(otp).toBeDefined()
    expect(otp?.props.some((prop) => prop.name === 'channel')).toBe(true)
    expect(otp?.props.some((prop) => prop.name === 'realm')).toBe(true)
    expect(otp?.props.some((prop) => prop.name === 'expiresAt')).toBe(true)
    for (const table of ['adm_user', 'ptl_user']) {
      const user = tables.find((entry) => entry.tableName === table)
      expect(user?.props.some((prop) => prop.name === 'phoneNormalized'), table).toBe(true)
    }
    await orm.close(true)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/otp-entity.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现实体**

```ts
// packages/console/src/identity/domain/entity/otp.entity.ts
import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'cm_otp' })
@Index({ properties: ['applicationId', 'realm', 'purpose', 'channel', 'target', 'status'] })
/** Shared one-time verification code table for all identity realms. */
export class OtpEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  otpId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'otp'
  }

  @Property({ type: 'string', length: FIELD_LENGTH.small })
  applicationId!: string

  @Property({ type: 'string', length: FIELD_LENGTH.tiny })
  realm!: 'admin' | 'portal'

  @Property({ type: 'string', length: FIELD_LENGTH.short })
  purpose!: 'password_reset' | 'register' | 'bind_email' | 'bind_phone'

  @Property({ type: 'string', length: FIELD_LENGTH.tiny })
  channel!: 'email' | 'sms'

  @Property({ type: 'string', length: FIELD_LENGTH.large })
  target!: string

  @Property({ type: 'string', length: FIELD_LENGTH.id, nullable: true })
  @Index()
  userId?: string

  @Property({ type: 'string', length: FIELD_LENGTH.medium })
  @Index()
  codeHash!: string

  @Property({ type: 'string', length: FIELD_LENGTH.tiny })
  status: 'ACTIVE' | 'CONSUMED' | 'REVOKED' = 'ACTIVE'

  @Property({ type: 'integer' })
  attempts = 0

  @Property({ type: 'datetime' })
  expiresAt!: Date

  @Property({ type: 'datetime', nullable: true })
  consumedAt?: Date
}
```

`packages/console/src/identity/domain/entity/user.entity.ts` 在 `emailNormalized` 后加入：

```ts
  @Property({ type: 'string', length: FIELD_LENGTH.small, nullable: true })
  phoneNormalized?: string
```

`portal-user.entity.ts` 与 `admin-user.entity.ts` 的类上各追加：

```ts
@Unique({ properties: ['applicationId', 'emailNormalized'] })
@Unique({ properties: ['applicationId', 'phoneNormalized'] })
```

`packages/console/src/identity/domain/entity/index.ts` 增加 `export * from './otp.entity.js'`；`packages/console/src/preset.ts` 导入 `OtpEntity` 并加入 `consoleEntities()` 返回数组。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/otp-entity.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/domain/entity packages/admin/src/identity/domain/entity/admin-user.entity.ts packages/console/src/preset.ts packages/console/test/otp-entity.test.ts
git commit -m "feat(console): add OTP entity and user phone fields"
```

---

### Task 4: 日期迁移版本与生成产物

**Files:**
- Create: `schemas/database/versions/2026-12-25_01-identity-otp/{manifest.json,sqlite/upgrade.sql,mysql/upgrade.sql,postgresql/upgrade.sql}`
- Modify: `tests/database-schema.test.ts`、`schemas/database/README.md`
- Generated: `schemas/database/latest/**`、`schemas/database/versions/index.json`、`packages/cli/templates/database/**`

- [ ] **Step 1: 写三方言 upgrade.sql**

`sqlite/upgrade.sql`：

```sql
-- Add phone binding fields, OTP storage and contact uniqueness.
alter table `adm_user` add column `phone_normalized` text null;
alter table `ptl_user` add column `phone_normalized` text null;

create table `cm_otp` (
  `otp_id` text not null primary key,
  `created_at` datetime not null,
  `updated_at` datetime not null,
  `application_id` text not null,
  `realm` text not null,
  `purpose` text not null,
  `channel` text not null,
  `target` text not null,
  `user_id` text null,
  `code_hash` text not null,
  `status` text not null default 'ACTIVE',
  `attempts` integer not null default 0,
  `expires_at` datetime not null,
  `consumed_at` datetime null
);
create index `cm_otp_application_id_realm_purpose_channel_target_status_index` on `cm_otp` (`application_id`, `realm`, `purpose`, `channel`, `target`, `status`);
create index `cm_otp_user_id_index` on `cm_otp` (`user_id`);
create index `cm_otp_code_hash_index` on `cm_otp` (`code_hash`);
create unique index `adm_user_application_id_email_normalized_unique` on `adm_user` (`application_id`, `email_normalized`);
create unique index `adm_user_application_id_phone_normalized_unique` on `adm_user` (`application_id`, `phone_normalized`);
create unique index `ptl_user_application_id_email_normalized_unique` on `ptl_user` (`application_id`, `email_normalized`);
create unique index `ptl_user_application_id_phone_normalized_unique` on `ptl_user` (`application_id`, `phone_normalized`);
```

`mysql/upgrade.sql`：

```sql
alter table `adm_user` add column `phone_normalized` varchar(64) null;
alter table `ptl_user` add column `phone_normalized` varchar(64) null;

create table `cm_otp` (
  `otp_id` varchar(32) not null primary key,
  `created_at` datetime(3) not null,
  `updated_at` datetime(3) not null,
  `application_id` varchar(64) not null,
  `realm` varchar(16) not null,
  `purpose` varchar(32) not null,
  `channel` varchar(16) not null,
  `target` varchar(256) not null,
  `user_id` varchar(32) null,
  `code_hash` varchar(128) not null,
  `status` varchar(16) not null default 'ACTIVE',
  `attempts` int not null default 0,
  `expires_at` datetime(3) not null,
  `consumed_at` datetime(3) null
) engine=InnoDB default charset=utf8mb4;
create index `cm_otp_application_id_realm_purpose_channel_target_status_index` on `cm_otp` (`application_id`, `realm`, `purpose`, `channel`, `target`, `status`);
create index `cm_otp_user_id_index` on `cm_otp` (`user_id`);
create index `cm_otp_code_hash_index` on `cm_otp` (`code_hash`);
create unique index `adm_user_application_id_email_normalized_unique` on `adm_user` (`application_id`, `email_normalized`);
create unique index `adm_user_application_id_phone_normalized_unique` on `adm_user` (`application_id`, `phone_normalized`);
create unique index `ptl_user_application_id_email_normalized_unique` on `ptl_user` (`application_id`, `email_normalized`);
create unique index `ptl_user_application_id_phone_normalized_unique` on `ptl_user` (`application_id`, `phone_normalized`);
```

`postgresql/upgrade.sql`：

```sql
alter table "adm_user" add column "phone_normalized" varchar(64) null;
alter table "ptl_user" add column "phone_normalized" varchar(64) null;

create table "cm_otp" (
  "otp_id" varchar(32) not null primary key,
  "created_at" timestamptz not null,
  "updated_at" timestamptz not null,
  "application_id" varchar(64) not null,
  "realm" varchar(16) not null,
  "purpose" varchar(32) not null,
  "channel" varchar(16) not null,
  "target" varchar(256) not null,
  "user_id" varchar(32) null,
  "code_hash" varchar(128) not null,
  "status" varchar(16) not null default 'ACTIVE',
  "attempts" integer not null default 0,
  "expires_at" timestamptz not null,
  "consumed_at" timestamptz null
);
create index "cm_otp_application_id_realm_purpose_channel_target_status_index" on "cm_otp" ("application_id", "realm", "purpose", "channel", "target", "status");
create index "cm_otp_user_id_index" on "cm_otp" ("user_id");
create index "cm_otp_code_hash_index" on "cm_otp" ("code_hash");
create unique index "adm_user_application_id_email_normalized_unique" on "adm_user" ("application_id", "email_normalized");
create unique index "adm_user_application_id_phone_normalized_unique" on "adm_user" ("application_id", "phone_normalized");
create unique index "ptl_user_application_id_email_normalized_unique" on "ptl_user" ("application_id", "email_normalized");
create unique index "ptl_user_application_id_phone_normalized_unique" on "ptl_user" ("application_id", "phone_normalized");
```

- [ ] **Step 2: 计算校验和并写 manifest**

Run:

```bash
cd schemas/database/versions/2026-12-25_01-identity-otp
shasum -a 256 sqlite/upgrade.sql mysql/upgrade.sql postgresql/upgrade.sql
```

创建 `manifest.json`（把命令输出填入 checksums）：

```json
{
  "id": "2026-12-25_01-identity-otp",
  "schemaVersion": 5,
  "date": "2026-12-25",
  "description": "新增 cm_otp、adm_user/ptl_user 手机号字段与邮箱/手机号唯一约束",
  "fromSchemaVersion": 4,
  "toSchemaVersion": 5,
  "breaking": false,
  "files": {
    "sqlite": "sqlite/upgrade.sql",
    "mysql": "mysql/upgrade.sql",
    "postgresql": "postgresql/upgrade.sql"
  },
  "checksums": {
    "sqlite": "sha256:<shasum sqlite 输出>",
    "mysql": "sha256:<shasum mysql 输出>",
    "postgresql": "sha256:<shasum postgresql 输出>"
  }
}
```

- [ ] **Step 3: 生成 latest 与 CLI 模板**

Run: `pnpm build && pnpm schema:generate`
Expected: 输出 `schemaVersion 5`；`latest/`、`versions/index.json`、`packages/cli/templates/database/` 更新。若 generator 生成的索引名与手写 upgrade SQL 不一致，以 generator 输出为准同步修改三个 `upgrade.sql` 并重新计算 checksums。

- [ ] **Step 4: 更新 schema 测试与 README**

`tests/database-schema.test.ts`：
- SQLite latest 测试 `expect(names).toHaveLength(27)` → `28`，追加 `expect(names).toContain('cm_otp')` 与 `cm_otp` 列断言（`otp_id/realm/channel/target/code_hash/attempts/expires_at`）；
- 用户列断言循环中追加 `expect(userColumns.map((column) => column.name), table).toContain('phone_normalized')`；
- MySQL/PostgreSQL 测试 `expect(tables).toHaveLength(26)` → `27`，`expect(indexes).toHaveLength(65)` → `72`；追加索引存在断言（`cm_otp_application_id_realm_purpose_channel_target_status_index`、`cm_otp_code_hash_index`、`adm_user_application_id_phone_normalized_unique`、`ptl_user_application_id_email_normalized_unique`）。

`schemas/database/README.md`：表清单增加 `| OTP | cm_otp |`，业务表计数 26 → 27；记录 `2026-12-25_01-identity-otp` 与升级前清理重复邮箱/手机号的 SQL：

```sql
select application_id, email_normalized, count(*) from adm_user where email_normalized is not null group by application_id, email_normalized having count(*) > 1;
select application_id, phone_normalized, count(*) from ptl_user where phone_normalized is not null group by application_id, phone_normalized having count(*) > 1;
```

- [ ] **Step 5: 运行 schema 测试**

Run: `pnpm schema:test`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add schemas/database schemas/config packages/cli/templates/database tests/database-schema.test.ts
git commit -m "feat(schema): add identity OTP table and phone columns"
```

---

### Task 5: 错误码、消息与联系方式规范化工具

**Files:**
- Modify: `packages/console/src/shared/domain/constant/console.constants.ts`、`packages/console/src/identity/domain/constant/identity.constants.ts`、`packages/console/src/identity/index.ts`
- Test: `packages/console/test/identity-contact-helpers.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/identity-contact-helpers.test.ts
import { describe, expect, it } from 'vitest'
import { ConsoleCodes, CONSOLE_MESSAGES } from '../src/shared/domain/constant/console.constants.js'
import { loginIdentifiers, parseContactIdentifier } from '../src/identity/domain/constant/identity.constants.js'

describe('contact identifier helpers', () => {
  it('normalizes email and phone into one channel + target', () => {
    expect(parseContactIdentifier({ email: ' User@Example.COM ' })).toEqual({
      channel: 'email',
      target: 'user@example.com'
    })
    expect(parseContactIdentifier({ phone: ' +86 138-0000-0000 ' })).toEqual({
      channel: 'sms',
      target: '+8613800000000'
    })
  })

  it('requires exactly one of email or phone', () => {
    expect(() => parseContactIdentifier({})).toThrow()
    expect(() => parseContactIdentifier({ email: 'a@b.co', phone: '13800000000' })).toThrow()
    expect(() => parseContactIdentifier({ phone: 'abc' })).toThrow()
  })

  it('builds de-duplicated login identifier candidates', () => {
    expect(loginIdentifiers(' User@Example.COM ')).toEqual(['user@example.com'])
    expect(loginIdentifiers(' +86 138-0000-0000 ')).toEqual(['+86 138-0000-0000', '+8613800000000'])
  })

  it('defines generic OTP error codes and messages', () => {
    expect(ConsoleCodes.OTP_REQUIRED.httpStatus).toBe(400)
    expect(ConsoleCodes.OTP_INVALID.httpStatus).toBe(400)
    expect(CONSOLE_MESSAGES['zh-CN']?.['console.otpRequired']).toBe('请先完成验证码校验')
    expect(CONSOLE_MESSAGES['en-US']?.['console.otpInvalid']).toBe(
      'The verification code is invalid or has expired'
    )
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/identity-contact-helpers.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现**

`console.constants.ts` 的 `ConsoleCodes` 增加：

```ts
  OTP_REQUIRED: { httpStatus: 400, messageKey: 'console.otpRequired' },
  OTP_INVALID: { httpStatus: 400, messageKey: 'console.otpInvalid' }
```

`CONSOLE_MESSAGES` zh-CN 增加 `'console.otpRequired': '请先完成验证码校验'`、`'console.otpInvalid': '验证码无效或已过期'`；en-US 增加 `'console.otpRequired': 'Verification code is required'`、`'console.otpInvalid': 'The verification code is invalid or has expired'`。

`identity.constants.ts` 替换为：

```ts
import { CommonCodes, ValidationError, type IdentityOtpChannel } from '@comlino/base'

export const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const PHONE = /^\+?[0-9]{5,20}$/

/** Default lifetime for administrator-reset temporary passwords (7 days). */
export const TEMPORARY_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const PASSWORD_RESET_OTP_TTL_MS = 15 * 60 * 1000
export const OTP_RESEND_INTERVAL_MS = 60 * 1000
export const MAX_OTP_ATTEMPTS = 5

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

export function normalizeEmail(value: string): string {
  const normalized = value.trim().toLowerCase()
  if (!EMAIL.test(normalized)) {
    throw new ValidationError(
      [{ field: 'email', code: 'INVALID_EMAIL', message: 'invalid email' }],
      CommonCodes.VALIDATION_FAILED
    )
  }
  return normalized
}

export function normalizePhone(value: string): string {
  const normalized = value.trim().replace(/[\s-]/g, '')
  if (!PHONE.test(normalized)) {
    throw new ValidationError(
      [{ field: 'phone', code: 'INVALID_PHONE', message: 'invalid phone' }],
      CommonCodes.VALIDATION_FAILED
    )
  }
  return normalized
}

/** Parse a body that must carry exactly one of `email` or `phone`. */
export function parseContactIdentifier(input: { email?: unknown; phone?: unknown }): {
  channel: IdentityOtpChannel
  target: string
} {
  const email = typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
  const phone = typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
  if ((email === undefined) === (phone === undefined)) {
    throw new ValidationError(
      [
        {
          field: email === undefined ? 'email' : 'phone',
          code: 'INVALID',
          message: 'provide exactly one of email or phone'
        }
      ],
      CommonCodes.VALIDATION_FAILED
    )
  }
  return email !== undefined
    ? { channel: 'email', target: normalizeEmail(email) }
    : { channel: 'sms', target: normalizePhone(phone!) }
}

/** Candidate account identifiers for login (username/email/phone unified namespace). */
export function loginIdentifiers(value: string): string[] {
  const candidates = [normalizeUsername(value)]
  try {
    const phone = normalizePhone(value)
    if (!candidates.includes(phone)) candidates.push(phone)
  } catch {
    // not a phone-shaped identifier
  }
  return candidates
}
```

`packages/console/src/identity/index.ts` 增加 `export * from './domain/constant/identity.constants.js'`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/identity-contact-helpers.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/shared/domain/constant/console.constants.ts packages/console/src/identity/domain/constant/identity.constants.ts packages/console/src/identity/index.ts packages/console/test/identity-contact-helpers.test.ts
git commit -m "feat(console): add OTP error codes and contact helpers"
```

---

### Task 6: `OtpRepository` 与共享测试 Helper

**Files:**
- Create: `packages/console/src/identity/service/identity-service-context.ts`、`packages/console/src/identity/repository/otp.repository.ts`、`packages/console/test/support/identity-test-app.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/otp-repository.test.ts`

- [ ] **Step 1: 创建测试 helper**

```ts
// packages/console/test/support/identity-test-app.ts
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { SecurityService } from '@comlino/core/security'
import type { HttpServer } from '@comlino/service'
import { apiComponent, httpComponent } from '@comlino/service'
import { consoleEntities } from '@comlino/console'
import { createPortalComponents, portalContributionSource, portalRealmEntities } from '@comlino/portal'

const KEY = Buffer.alloc(32, 41).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 42).toString('base64')
const APP_ID = 'identity-test-app'

export interface IdentityTestAppOptions {
  otp?: NonNullable<ApplicationConfig['security']>['otp']
}

export async function startIdentityTestApp(options: IdentityTestAppOptions = {}) {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny',
      requireAccessDeclaration: true,
      csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true,
      ...(options.otp !== undefined ? { otp: options.otp } : {})
    }
  }
  const app = new ComlinoApplication({
    applicationId: APP_ID,
    realm: 'portal',
    target: 'portal',
    config: new ConfigService(value, process.cwd()),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: APP_ID }),
      apiComponent(),
      httpComponent({
        listen: false,
        after: ['portalEndpoints', 'identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
        authorizationService: 'iam',
        authService: 'identity',
        auditService: 'audit'
      })
    ],
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
    }
  })
  await app.start()
  return {
    app,
    server: app.ctx.get('http') as HttpServer,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    tokens: (app.ctx.get('security') as SecurityService).tokens
  }
}
```

- [ ] **Step 2: 写失败测试**

```ts
// packages/console/test/otp-repository.test.ts
import { describe, expect, it } from 'vitest'
import { OtpRepository } from '../src/identity/repository/otp.repository.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('OtpRepository', () => {
  it('inserts, queries active rows, revokes and consumes conditionally', async () => {
    const { app, db } = await startIdentityTestApp()
    try {
      const repo = new OtpRepository(db, 'identity-test-app')
      const created = await repo.insert({
        realm: 'portal',
        purpose: 'password_reset',
        channel: 'email',
        target: 'user@example.com',
        codeHash: 'hash-1',
        expiresAt: new Date(Date.now() + 60_000)
      })
      const found = await repo.findActiveByTarget({
        realm: 'portal',
        purpose: 'password_reset',
        channel: 'email',
        target: 'user@example.com'
      })
      expect(found?.otpId).toBe(created.otpId)

      const next = await repo.insert({
        realm: 'portal',
        purpose: 'password_reset',
        channel: 'email',
        target: 'user@example.com',
        codeHash: 'hash-2',
        expiresAt: new Date(Date.now() + 60_000)
      })
      expect(
        await repo.revokeActiveByTarget({
          realm: 'portal',
          purpose: 'password_reset',
          channel: 'email',
          target: 'user@example.com'
        })
      ).toBe(1)
      expect(
        await repo.findActiveByTarget({
          realm: 'portal',
          purpose: 'password_reset',
          channel: 'email',
          target: 'user@example.com'
        })
      ).toBeUndefined()

      const active = await repo.insert({
        realm: 'portal',
        purpose: 'register',
        channel: 'sms',
        target: '13800000000',
        codeHash: 'hash-3',
        expiresAt: new Date(Date.now() + 60_000)
      })
      expect(await repo.markConsumed(active.otpId, new Date())).toBe(true)
      expect(await repo.markConsumed(active.otpId, new Date())).toBe(false)
      expect(await repo.incrementAttempts(next.otpId)).toBe(1)
      await repo.markRevoked(next.otpId)
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 3: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/otp-repository.test.ts`
Expected: FAIL。

- [ ] **Step 4: 实现 service context 与仓储**

```ts
// packages/console/src/identity/service/identity-service-context.ts
import { randomUUID } from 'node:crypto'
import type { ExecutionContext, Principal } from '@comlino/base'

/** Trusted system execution context for identity service transactions. */
export function identityServiceContext(applicationId: string, realm: 'admin' | 'portal'): ExecutionContext {
  const principal: Principal = { id: 'system', kind: 'system', purpose: 'identity' }
  return {
    applicationId,
    realm,
    requestId: randomUUID(),
    traceId: randomUUID(),
    executionId: randomUUID(),
    principal,
    actor: principal,
    scope: { type: 'system' },
    locale: 'en-US',
    timezone: 'UTC'
  }
}
```

```ts
// packages/console/src/identity/repository/otp.repository.ts
import type { FilterQuery } from '@mikro-orm/core'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel, IdentityOtpPurpose, IdentityOtpRealm } from '@comlino/base'
import { OtpEntity } from '../domain/entity/otp.entity.js'

export interface NewOtpRecord {
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  userId?: string
  codeHash: string
  expiresAt: Date
}

export interface OtpTargetFilter {
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
}

/** Persistence boundary for the shared cm_otp table. */
export class OtpRepository {
  private readonly repository: BoundaryRepository<OtpEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.repository = db.boundaryRepository(OtpEntity, { applicationId })
  }

  async insert(input: NewOtpRecord): Promise<OtpEntity> {
    return this.repository.create({
      realm: input.realm,
      purpose: input.purpose,
      channel: input.channel,
      target: input.target,
      ...(input.userId !== undefined ? { userId: input.userId } : {}),
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
      status: 'ACTIVE',
      attempts: 0
    })
  }

  async findActiveByTarget(filter: OtpTargetFilter): Promise<OtpEntity | undefined> {
    const where: FilterQuery<OtpEntity> = {
      realm: filter.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target: filter.target,
      status: 'ACTIVE'
    }
    return (await this.repository.find(where, { orderBy: { createdAt: 'desc' }, limit: 1 }))[0]
  }

  async revokeActiveByTarget(filter: OtpTargetFilter): Promise<number> {
    const where: FilterQuery<OtpEntity> = {
      realm: filter.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target: filter.target,
      status: 'ACTIVE'
    }
    return this.repository.nativeUpdate(where, { status: 'REVOKED' })
  }

  async revokeActiveByUser(filter: {
    realm: IdentityOtpRealm
    purpose: IdentityOtpPurpose
    userId: string
  }): Promise<number> {
    const where: FilterQuery<OtpEntity> = {
      realm: filter.realm,
      purpose: filter.purpose,
      userId: filter.userId,
      status: 'ACTIVE'
    }
    return this.repository.nativeUpdate(where, { status: 'REVOKED' })
  }

  async markConsumed(otpId: string, now: Date): Promise<boolean> {
    const where: FilterQuery<OtpEntity> = { otpId, status: 'ACTIVE' }
    return (await this.repository.nativeUpdate(where, { status: 'CONSUMED', consumedAt: now })) > 0
  }

  async incrementAttempts(otpId: string): Promise<number> {
    const row = await this.repository.findOne({ otpId } as FilterQuery<OtpEntity>)
    if (!row) return 0
    const next = row.attempts + 1
    await this.repository.nativeUpdate({ otpId } as FilterQuery<OtpEntity>, { attempts: next })
    return next
  }

  async markRevoked(otpId: string): Promise<void> {
    await this.repository.nativeUpdate({ otpId } as FilterQuery<OtpEntity>, { status: 'REVOKED' })
  }
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/otp-repository.test.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/console/src/identity/repository packages/console/src/identity/service/identity-service-context.ts packages/console/test/otp-repository.test.ts packages/console/test/support/identity-test-app.ts
git commit -m "feat(console): add OTP repository and test harness"
```

---

### Task 7: OTP 通用服务组（发送 / 查询 / 校验分离）

**Files:**
- Create: `packages/console/src/identity/service/otp-send.service.ts`、`otp-query.service.ts`、`otp-verify.service.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/otp-services.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/otp-services.test.ts
import { describe, expect, it } from 'vitest'
import type { DomainEvent, IdentityOtpSendPayload } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import { OtpRepository } from '../src/identity/repository/otp.repository.js'
import { OtpQueryService } from '../src/identity/service/otp-query.service.js'
import { OtpSendService } from '../src/identity/service/otp-send.service.js'
import { OtpVerifyService } from '../src/identity/service/otp-verify.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('OTP services', () => {
  it('sends email and sms codes, stores only digests, and publishes events', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const sender = new OtpSendService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const query = new OtpQueryService({ applicationId: 'identity-test-app', realm: 'portal' }, db)

      const email = await sender.sendOtp({ purpose: 'register', channel: 'email', target: 'User@Example.com' })
      expect(email.issued).toBe(true)
      expect(delivered).toHaveLength(1)
      expect(delivered[0]?.target).toBe('user@example.com')
      expect(delivered[0]?.code.length).toBeGreaterThan(32)
      const repo = new OtpRepository(db, 'identity-test-app')
      const stored = await repo.findActiveByTarget({
        realm: 'portal', purpose: 'register', channel: 'email', target: 'user@example.com'
      })
      expect(stored?.codeHash).not.toBe(delivered[0]?.code)

      expect(
        await sender.sendOtp({ purpose: 'register', channel: 'email', target: 'user@example.com' })
      ).toEqual({ issued: false, reason: 'throttled' })

      const sms = await sender.sendOtp({ purpose: 'password_reset', channel: 'sms', target: '138 0000 0000' })
      expect(sms.issued).toBe(true)
      expect(delivered[1]?.code).toMatch(/^\d{6}$/)

      const summary = await query.queryOtp({ purpose: 'register', channel: 'email', target: 'user@example.com' })
      expect(summary?.otpId).toBe(delivered[0]?.otpId)
      expect(summary).not.toHaveProperty('codeHash')
    } finally {
      await app.stop()
    }
  })

  it('verifies, locks after max failed attempts, consumes once and revokes active codes', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const sender = new OtpSendService(
        { applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const verifier = new OtpVerifyService(
        { applicationId: 'identity-test-app', realm: 'portal', maxAttempts: 3 },
        db,
        tokens
      )
      await sender.sendOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', userId: 'usr_1' })
      const code = delivered[0]!.code
      for (let index = 0; index < 3; index += 1) {
        expect(
          await verifier.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: 'wrong' })
        ).toBeUndefined()
      }
      expect(
        await verifier.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code })
      ).toBeUndefined()

      await sender.sendOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', userId: 'usr_1' })
      const second = delivered[1]!
      expect(
        await verifier.verifyOtp({ purpose: 'password_reset', channel: 'email', target: 'bind@example.com', code: second.code })
      ).toBeUndefined()
      const verified = await verifier.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: second.code })
      expect(verified?.otpId).toBe(second.otpId)
      expect(await verifier.consumeOtp(verified!.otpId)).toBe(true)
      expect(await verifier.consumeOtp(verified!.otpId)).toBe(false)

      await sender.sendOtp({ purpose: 'password_reset', channel: 'sms', target: '13800000001', userId: 'usr_1' })
      expect(await verifier.revokeActive({ purpose: 'password_reset', userId: 'usr_1' })).toBe(1)
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/otp-services.test.ts`
Expected: FAIL（三个服务不存在）。

- [ ] **Step 3: 实现三个独立服务**

```ts
// packages/console/src/identity/service/otp-send.service.ts
import { randomInt, randomUUID } from 'node:crypto'
import type {
  DomainEvent,
  IdentityOtpChannel,
  IdentityOtpPurpose,
  IdentityOtpRealm,
  IdentityOtpSendPayload
} from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { TokenService } from '@comlino/core/security'
import { OTP_RESEND_INTERVAL_MS, normalizeEmail, normalizePhone } from '../domain/constant/identity.constants.js'
import { OtpRepository } from '../repository/otp.repository.js'
import { identityServiceContext } from './identity-service-context.js'

export interface SendOtpInput {
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  userId?: string
  correlationId?: string
}

export type SendOtpResult =
  | { issued: true; otpId: string; expiresAt: Date }
  | { issued: false; reason: 'throttled' }

export interface OtpSendServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  ttlMs?: number
  resendIntervalMs?: number
  onDeliveryError?: (error: unknown, info: { otpId?: string; purpose: IdentityOtpPurpose; channel: IdentityOtpChannel }) => void
}

/** Creates OTP records (digest only) and publishes identity.otp.send events. */
export class OtpSendService {
  private readonly repository: OtpRepository

  constructor(
    private readonly options: OtpSendServiceOptions,
    private readonly db: DatabaseService,
    private readonly tokens: TokenService,
    private readonly events: EventBus
  ) {
    this.repository = new OtpRepository(db, options.applicationId)
  }

  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    const target = input.channel === 'email' ? normalizeEmail(input.target) : normalizePhone(input.target)
    const realm = this.options.realm
    const recent = await this.repository.findActiveByTarget({
      realm, purpose: input.purpose, channel: input.channel, target
    })
    const resendIntervalMs = this.options.resendIntervalMs ?? OTP_RESEND_INTERVAL_MS
    if (recent && recent.createdAt.getTime() + resendIntervalMs > Date.now()) {
      return { issued: false, reason: 'throttled' }
    }
    const ttlMs = this.options.ttlMs ?? 15 * 60 * 1000
    const now = new Date()
    let code: string
    let codeHash: string
    let expiresAt: Date
    if (input.channel === 'email') {
      const pair = this.tokens.createToken(ttlMs, now)
      code = pair.token
      codeHash = pair.digest
      expiresAt = pair.expiresAt
    } else {
      code = String(randomInt(0, 1_000_000)).padStart(6, '0')
      codeHash = this.tokens.digestToken(code)
      expiresAt = new Date(now.getTime() + ttlMs)
    }
    const created = await this.db.transaction(identityServiceContext(this.options.applicationId, realm), async () => {
      await this.repository.revokeActiveByTarget({
        realm, purpose: input.purpose, channel: input.channel, target
      })
      const row = await this.repository.insert({
        realm,
        purpose: input.purpose,
        channel: input.channel,
        target,
        ...(input.userId !== undefined ? { userId: input.userId } : {}),
        codeHash,
        expiresAt
      })
      return { otpId: row.otpId, expiresAt: row.expiresAt }
    })
    const event: DomainEvent<IdentityOtpSendPayload> = {
      id: randomUUID(),
      type: IDENTITY_OTP_SEND_EVENT,
      version: 1,
      occurredAt: new Date(),
      applicationId: this.options.applicationId,
      scope: { type: 'system' },
      actor: { id: 'system', kind: 'system', purpose: 'identity' },
      correlationId: input.correlationId ?? randomUUID(),
      payload: {
        otpId: created.otpId,
        applicationId: this.options.applicationId,
        realm,
        purpose: input.purpose,
        channel: input.channel,
        target,
        code,
        expiresAt: created.expiresAt
      }
    }
    try {
      if (this.events.listenerCount(IDENTITY_OTP_SEND_EVENT) === 0) {
        console.warn('[identity.otp.send] no event listener registered')
      }
      await this.events.publish(event)
    } catch (error) {
      this.options.onDeliveryError?.(error, { otpId: created.otpId, purpose: input.purpose, channel: input.channel })
    }
    return { issued: true, otpId: created.otpId, expiresAt: created.expiresAt }
  }
}
```

```ts
// packages/console/src/identity/service/otp-query.service.ts
import type { IdentityOtpChannel, IdentityOtpPurpose, IdentityOtpRealm } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { normalizeEmail, normalizePhone } from '../domain/constant/identity.constants.js'
import { OtpRepository } from '../repository/otp.repository.js'

export interface OtpQuery {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
}

export interface OtpSummary {
  otpId: string
  realm: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  status: 'ACTIVE' | 'CONSUMED' | 'REVOKED'
  attempts: number
  expiresAt: Date
  createdAt: Date
}

export interface OtpQueryServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
}

/** Read-only queries for active OTP metadata (never returns code or hash). */
export class OtpQueryService {
  private readonly repository: OtpRepository

  constructor(private readonly options: OtpQueryServiceOptions, db: DatabaseService) {
    this.repository = new OtpRepository(db, options.applicationId)
  }

  async queryOtp(filter: OtpQuery): Promise<OtpSummary | undefined> {
    const target = filter.channel === 'email' ? normalizeEmail(filter.target) : normalizePhone(filter.target)
    const row = await this.repository.findActiveByTarget({
      realm: filter.realm ?? this.options.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target
    })
    if (!row) return undefined
    return {
      otpId: row.otpId,
      realm: row.realm,
      purpose: row.purpose,
      channel: row.channel,
      target: row.target,
      status: row.status,
      attempts: row.attempts,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt
    }
  }
}
```

```ts
// packages/console/src/identity/service/otp-verify.service.ts
import type { IdentityOtpChannel, IdentityOtpPurpose, IdentityOtpRealm } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { TokenService } from '@comlino/core/security'
import { MAX_OTP_ATTEMPTS, normalizeEmail, normalizePhone } from '../domain/constant/identity.constants.js'
import { OtpRepository } from '../repository/otp.repository.js'
import { identityServiceContext } from './identity-service-context.js'

export interface VerifyOtpInput {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel: IdentityOtpChannel
  target: string
  code: string
}

export interface VerifiedOtp {
  otpId: string
  userId?: string
  target: string
  expiresAt: Date
}

export interface RevokeActiveInput {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel?: IdentityOtpChannel
  target?: string
  userId?: string
}

export interface OtpVerifyServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  maxAttempts?: number
}

/** Verifies, consumes and revokes OTP codes with attempt locking. */
export class OtpVerifyService {
  private readonly repository: OtpRepository

  constructor(
    private readonly options: OtpVerifyServiceOptions,
    private readonly db: DatabaseService,
    private readonly tokens: TokenService
  ) {
    this.repository = new OtpRepository(db, options.applicationId)
  }

  async verifyOtp(input: VerifyOtpInput): Promise<VerifiedOtp | undefined> {
    const realm = input.realm ?? this.options.realm
    const target = input.channel === 'email' ? normalizeEmail(input.target) : normalizePhone(input.target)
    const row = await this.repository.findActiveByTarget({
      realm, purpose: input.purpose, channel: input.channel, target
    })
    if (!row) return undefined
    const maxAttempts = this.options.maxAttempts ?? MAX_OTP_ATTEMPTS
    if (row.expiresAt.getTime() <= Date.now() || row.attempts >= maxAttempts) return undefined
    if (!this.tokens.verifyToken(input.code, row.codeHash)) {
      const attempts = await this.repository.incrementAttempts(row.otpId)
      if (attempts >= maxAttempts) await this.repository.markRevoked(row.otpId)
      return undefined
    }
    return {
      otpId: row.otpId,
      ...(row.userId !== undefined ? { userId: row.userId } : {}),
      target: row.target,
      expiresAt: row.expiresAt
    }
  }

  async consumeOtp(otpId: string): Promise<boolean> {
    return this.repository.markConsumed(otpId, new Date())
  }

  async verifyAndConsumeOtp(input: VerifyOtpInput): Promise<VerifiedOtp | undefined> {
    const verified = await this.verifyOtp(input)
    if (!verified) return undefined
    return this.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => ((await this.consumeOtp(verified.otpId)) ? verified : undefined)
    )
  }

  async revokeActive(input: RevokeActiveInput): Promise<number> {
    const realm = input.realm ?? this.options.realm
    if (input.userId !== undefined) {
      return this.repository.revokeActiveByUser({ realm, purpose: input.purpose, userId: input.userId })
    }
    if (input.channel === undefined || input.target === undefined) {
      throw new Error('revokeActive requires userId or channel + target')
    }
    const target = input.channel === 'email' ? normalizeEmail(input.target) : normalizePhone(input.target)
    return this.repository.revokeActiveByTarget({
      realm, purpose: input.purpose, channel: input.channel, target
    })
  }
}
```

`packages/console/src/identity/index.ts` 导出三个服务。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/otp-services.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/service/otp-send.service.ts packages/console/src/identity/service/otp-query.service.ts packages/console/src/identity/service/otp-verify.service.ts packages/console/src/identity/index.ts packages/console/test/otp-services.test.ts
git commit -m "feat(console): split generic OTP services by function"
```

---

### Task 8: 拆分 `IdentityRegistrationService`、映射器与最小改动 `IdentityService`

**Files:**
- Create: `packages/console/src/identity/domain/types/safe-user.types.ts`、`packages/console/src/identity/domain/mapper/safe-user.mapper.ts`、`packages/console/src/identity/service/identity-registration.service.ts`
- Modify: `packages/console/src/identity/service/identity.service.ts`、`packages/console/src/identity/component.ts`、`packages/console/src/identity/index.ts`、`packages/console/src/index.ts`
- Test: `packages/console/test/identity-base.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/identity-base.test.ts
import { describe, expect, it } from 'vitest'
import type { IdentityService } from '../src/identity/service/identity.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('IdentityService base extensions', () => {
  it('supports email and phone account identifiers with login normalization', async () => {
    const { app } = await startIdentityTestApp({ otp: { enabled: true } })
    try {
      const identity = app.ctx.get('identity') as IdentityService
      expect(app.ctx.get('identityOtpSender')).toBeDefined()
      expect(app.ctx.get('identityOtpQuery')).toBeDefined()
      expect(app.ctx.get('identityOtpVerify')).toBeDefined()
      const byEmail = await identity.register({ email: 'Email.User@Example.com', password: 'correct horse battery' })
      expect(byEmail.username).toBe('email.user@example.com')
      expect(byEmail.contactBindingRequired).toBe(true)
      const byPhone = await identity.register({ phone: '138 0000 0001', password: 'correct horse battery' })
      expect(byPhone.username).toBe('13800000001')
      expect(byPhone.phone).toBe('13800000001')
      expect((await identity.login({ username: 'email.user@example.com', password: 'correct horse battery' })).user.id).toBe(byEmail.id)
      expect((await identity.login({ username: '138 0000 0001', password: 'correct horse battery' })).user.id).toBe(byPhone.id)
    } finally {
      await app.stop()
    }
  })

  it('rejects conflicting email/phone and invalid identifier counts', async () => {
    const { app } = await startIdentityTestApp()
    try {
      const identity = app.ctx.get('identity') as IdentityService
      await identity.register({ username: 'alice', email: 'alice@example.com', password: 'correct horse battery' })
      await expect(
        identity.register({ username: 'bob', email: 'alice@example.com', password: 'correct horse battery' })
      ).rejects.toMatchObject({ args: { field: 'email' } })
      await expect(
        identity.register({ email: 'a@b.co', phone: '13800000000', password: 'correct horse battery' })
      ).rejects.toMatchObject({ status: { code: 'COMMON.VALIDATION_FAILED' } })
      await expect(identity.register({ password: 'correct horse battery' })).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' }
      })
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/identity-base.test.ts`
Expected: FAIL。

- [ ] **Step 3: 创建 SafeUser 类型、mapper 与注册服务**

```ts
// packages/console/src/identity/domain/types/safe-user.types.ts
/** User shape safe to return over HTTP. */
export interface SafeUser {
  id: string
  applicationId: string
  username: string
  displayName: string
  email?: string
  phone?: string
  status: string
  locale: string
  timezone: string
  lastLoginAt?: Date
  passwordChangeRequired: boolean
  contactBindingRequired: boolean
}

export interface SafeUserProfile extends SafeUser {
  passwordExpired: boolean
}
```

```ts
// packages/console/src/identity/domain/mapper/safe-user.mapper.ts
import type { SafeUser } from '../types/safe-user.types.js'

/** Map a persisted user row to the transport-safe shape. */
export function toSafeUser(
  user: {
    userId: string
    applicationId: string
    usernameNormalized: string
    displayName: string
    emailNormalized?: string
    phoneNormalized?: string
    status: string
    locale: string
    timezone: string
    lastLoginAt?: Date
    passwordChangeRequired?: boolean
  },
  options: { verificationEnabled: boolean }
): SafeUser {
  return {
    id: user.userId,
    applicationId: user.applicationId,
    username: user.usernameNormalized,
    displayName: user.displayName,
    ...(user.emailNormalized !== undefined ? { email: user.emailNormalized } : {}),
    ...(user.phoneNormalized !== undefined ? { phone: user.phoneNormalized } : {}),
    status: user.status,
    locale: user.locale,
    timezone: user.timezone,
    ...(user.lastLoginAt !== undefined ? { lastLoginAt: user.lastLoginAt } : {}),
    passwordChangeRequired: user.passwordChangeRequired === true,
    contactBindingRequired:
      options.verificationEnabled && (!user.emailNormalized || !user.phoneNormalized)
  }
}
```

```ts
// packages/console/src/identity/service/identity-registration.service.ts
import {
  CommonCodes,
  ConflictError,
  ValidationError,
  type IdentityOtpChannel
} from '@comlino/base'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import {
  USERNAME,
  normalizeEmail,
  normalizePhone,
  normalizeUsername
} from '../domain/constant/identity.constants.js'
import type { CredentialBase, UserBase } from '../domain/entity/index.js'
import { toSafeUser } from '../domain/mapper/safe-user.mapper.js'
import type { SafeUser } from '../domain/types/safe-user.types.js'
import type { IdentityAuditEvent } from './identity.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface RegistrationInput {
  username?: string
  password: string
  displayName?: string
  email?: string
  phone?: string
  locale?: string
  timezone?: string
}

export interface IdentityRegistrationServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  entities: { user: typeof UserBase; credential: typeof CredentialBase }
  passwords: PasswordHasher
  verificationEnabled?: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

function invalid(field: string, message: string): ValidationError {
  return new ValidationError(
    [{ field, code: 'INVALID', message }],
    CommonCodes.VALIDATION_FAILED
  )
}

/** Basic identity registration: account identifier rules, uniqueness and persistence. */
export class IdentityRegistrationService {
  private readonly users: BoundaryRepository<UserBase>
  private readonly credentials: BoundaryRepository<CredentialBase>

  constructor(
    private readonly options: IdentityRegistrationServiceOptions,
    private readonly db: DatabaseService
  ) {
    this.users = db.boundaryRepository(options.entities.user, { applicationId: options.applicationId })
    this.credentials = db.boundaryRepository(options.entities.credential, {
      applicationId: options.applicationId
    })
  }

  async register(
    input: RegistrationInput,
    options: { passwordChangeRequired?: boolean } = {}
  ): Promise<SafeUser> {
    if (!input.password || input.password.length < 8) {
      throw invalid('password', 'password must be at least 8 characters')
    }
    const usernameInput = typeof input.username === 'string' ? input.username.trim() : ''
    const emailInput =
      typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
    const phoneInput =
      typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
    if (usernameInput === '' && emailInput === undefined && phoneInput === undefined) {
      throw invalid('username', 'username, email or phone is required')
    }
    if (emailInput !== undefined && phoneInput !== undefined) {
      throw new ValidationError(
        [{ field: 'email', code: 'INVALID', message: 'provide at most one of email or phone' }],
        CommonCodes.VALIDATION_FAILED
      )
    }
    let usernameNormalized: string
    if (usernameInput !== '') {
      if (!USERNAME.test(usernameInput)) throw invalid('username', 'username must be 3-64 characters')
      usernameNormalized = normalizeUsername(usernameInput)
    } else {
      usernameNormalized =
        emailInput !== undefined ? normalizeEmail(emailInput) : normalizePhone(phoneInput!)
      if (usernameNormalized.length > 128) throw invalid('email', 'email is too long')
    }
    const emailNormalized = emailInput !== undefined ? normalizeEmail(emailInput) : undefined
    const phoneNormalized = phoneInput !== undefined ? normalizePhone(phoneInput) : undefined
    const passwordHash = await this.options.passwords.hash(input.password)
    try {
      const created = await this.db.transaction(
        identityServiceContext(this.options.applicationId, this.options.realm),
        async () => {
          if (await this.users.findOne({ usernameNormalized })) {
            throw new ConflictError(undefined, { field: 'username' })
          }
          if (emailNormalized !== undefined && (await this.users.findOne({ emailNormalized }))) {
            throw new ConflictError(undefined, { field: 'email' })
          }
          if (phoneNormalized !== undefined && (await this.users.findOne({ phoneNormalized }))) {
            throw new ConflictError(undefined, { field: 'phone' })
          }
          const user = await this.users.create({
            usernameNormalized,
            displayName:
              input.displayName?.trim() ||
              usernameInput ||
              emailNormalized ||
              phoneNormalized ||
              usernameNormalized,
            ...(emailNormalized !== undefined ? { emailNormalized } : {}),
            ...(phoneNormalized !== undefined ? { phoneNormalized } : {}),
            status: 'ACTIVE',
            locale: input.locale ?? 'zh-CN',
            timezone: input.timezone ?? 'UTC',
            passwordChangeRequired: options.passwordChangeRequired === true,
            createdBy: 'system',
            updatedBy: 'system'
          })
          await this.credentials.create({
            userId: user.userId,
            type: 'password',
            identifier: usernameNormalized,
            secretHash: passwordHash.hash,
            status: 'ACTIVE'
          })
          await this.options.onAudit?.({
            action: 'REGISTER',
            success: true,
            code: 'OK',
            userId: user.userId,
            username: usernameNormalized
          })
          return toSafeUser(user, {
            verificationEnabled: this.options.verificationEnabled === true
          })
        }
      )
      return created
    } catch (error) {
      if (error instanceof ConflictError) throw error
      if (/unique|duplicate/i.test((error as Error).message)) {
        if (/email/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'email' })
        if (/phone/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'phone' })
        throw new ConflictError(undefined, { field: 'username' })
      }
      throw error
    }
  }
}
```

- [ ] **Step 4: 最小改动 `IdentityService`**

`identity.service.ts`：
1. 删除本地 `SafeUser`/`SafeUserProfile`/`RegistrationInput` 接口定义，改为导入并 re-export：

```ts
import type { SafeUser, SafeUserProfile } from '../domain/types/safe-user.types.js'
import type { RegistrationInput } from './identity-registration.service.js'
import { IdentityRegistrationService } from './identity-registration.service.js'
import { toSafeUser } from '../domain/mapper/safe-user.mapper.js'
import { loginIdentifiers, normalizeEmail, normalizeUsername } from '../domain/constant/identity.constants.js'
export type { SafeUser, SafeUserProfile } from '../domain/types/safe-user.types.js'
export type { RegistrationInput } from './identity-registration.service.js'
```

2. `IdentityAuditEvent['action']` 增加 `PASSWORD_RESET_REQUESTED | PASSWORD_RESET_COMPLETED | REGISTER_OTP_SENT | CONTACT_OTP_SENT | EMAIL_BOUND | PHONE_BOUND`，并增加可选 `channel?: IdentityOtpChannel`（`import type { IdentityOtpChannel } from '@comlino/base'`）。

3. `IdentityServiceOptions` 增加 `verificationEnabled?: boolean`。

4. `IdentityService` 字段增加 `private readonly registration: IdentityRegistrationService`，构造函数中初始化（用 `options.entities`、`options.passwords`、`options.verificationEnabled`、`options.onAudit` 和 `db`）。

5. 删除原 `register` 方法体，替换为委托：

```ts
  async register(
    input: RegistrationInput,
    options: { passwordChangeRequired?: boolean } = {}
  ): Promise<SafeUser> {
    const created = await this.registration.register(input, options)
    await this.options.onUserReady?.(created)
    return created
  }
```

6. `login` 中用户解析改为：

```ts
    const loginId = normalizeUsername(input.username)
    let user: UserBase | null = null
    for (const candidate of loginIdentifiers(input.username)) {
      user = await this.users.findOne({ usernameNormalized: candidate })
      if (user) break
    }
    if (!user && EMAIL.test(loginId)) {
      user = await this.users.findOne({ emailNormalized: loginId })
    }
```

凭据查询的 `identifier` 使用 `user.usernameNormalized`；审计里的 `username` 使用 `loginId`（其余登录逻辑不变）。

7. 删除原私有 `toSafeUser` 方法与 `normalizeUsername`/`normalizeEmail` 私有函数；`me()` 等处 `toSafeUser(...)` 调用改为：

```ts
toSafeUser(user, { verificationEnabled: this.options.verificationEnabled === true })
```

- [ ] **Step 5: 组件装配提供三个 OTP 服务**

`packages/console/src/identity/component.ts`：
- 导入 `EventBus`、`OtpSendService`、`OtpQueryService`、`OtpVerifyService`。
- `declare module 'cordis'` 增加：

```ts
    identityOtpSender: OtpSendService
    identityOtpQuery: OtpQueryService
    identityOtpVerify: OtpVerifyService
```

- 组件 `provides` 改为 `['identity', 'identityOtpSender', 'identityOtpQuery', 'identityOtpVerify']`，`inject` 增加 `'domainEvents'`。
- `apply` 中：

```ts
      const otpConfig = config.config.security?.otp
      const sender = new OtpSendService(
        {
          applicationId: options.applicationId,
          realm: options.realm,
          ...(otpConfig?.ttlSeconds !== undefined ? { ttlMs: otpConfig.ttlSeconds * 1000 } : {}),
          ...(otpConfig?.resendIntervalSeconds !== undefined
            ? { resendIntervalMs: otpConfig.resendIntervalSeconds * 1000 }
            : {}),
          onDeliveryError: (error) => {
            console.warn('[identity.otp.send] delivery failed', error)
          }
        },
        getDb(ctx),
        security.tokens,
        ctx.get('domainEvents') as EventBus
      )
      const query = new OtpQueryService(
        { applicationId: options.applicationId, realm: options.realm },
        getDb(ctx)
      )
      const verify = new OtpVerifyService(
        {
          applicationId: options.applicationId,
          realm: options.realm,
          ...(otpConfig?.maxAttempts !== undefined ? { maxAttempts: otpConfig.maxAttempts } : {})
        },
        getDb(ctx),
        security.tokens
      )
      const disposeSender = ctx.provide('identityOtpSender', sender)
      const disposeQuery = ctx.provide('identityOtpQuery', query)
      const disposeVerify = ctx.provide('identityOtpVerify', verify)
```

- `IdentityService` 选项传入 `verificationEnabled: otpConfig?.enabled === true`；return 中释放四个 disposer。
- `packages/console/src/identity/index.ts` 导出新文件：`domain/mapper/safe-user.mapper.js`、`domain/types/safe-user.types.js`、`service/identity-registration.service.js`；`packages/console/src/index.ts` 确保导出 `./identity/index.js`（去重后保留单一导出）。

- [ ] **Step 6: 运行测试与回归**

Run: `pnpm vitest run packages/console/test/identity-base.test.ts packages/console/test/otp-services.test.ts packages/console/test/otp-repository.test.ts`
Expected: PASS。

Run: `pnpm vitest run packages/console/test packages/portal/test`
Expected: PASS；如既有测试断言 `SafeUser` 精确形状，更新断言加入 `phone`/`contactBindingRequired` 字段。

- [ ] **Step 7: 提交**

```bash
git add packages/console/src/identity packages/console/src/index.ts packages/console/test/identity-base.test.ts
git commit -m "refactor(console): split identity registration service and wire OTP services"
```

---

### Task 9: 通用重置模板拆分为申请 / 确认两个服务

**Files:**
- Create: `packages/console/src/identity/service/password-reset-request.service.ts`、`password-reset-confirm.service.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/password-reset-services.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/password-reset-services.test.ts
import { describe, expect, it } from 'vitest'
import type { DomainEvent, IdentityOtpSendPayload } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import type { SecurityService } from '@comlino/core/security'
import { OtpSendService } from '../src/identity/service/otp-send.service.js'
import { OtpVerifyService } from '../src/identity/service/otp-verify.service.js'
import { PasswordResetConfirmService } from '../src/identity/service/password-reset-confirm.service.js'
import { PasswordResetRequestService } from '../src/identity/service/password-reset-request.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('password reset services', () => {
  it('requests and confirms resets through email and phone channels', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const security = app.ctx.get('security') as SecurityService
      const sender = new OtpSendService({ applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined }, db, tokens, events)
      const verifier = new OtpVerifyService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens)
      const user = await app.ctx.get('identity').register({
        username: 'reset-user', email: 'reset@example.com', phone: '13800000002', password: 'old password 123'
      })
      let currentHash = (await security.passwords.hash('old password 123')).hash
      let applied = 0
      const requestService = new PasswordResetRequestService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        sender,
        target: {
          findActiveUserByEmail: async (email) => (email === 'reset@example.com' ? { userId: user.id, email } : undefined),
          findActiveUserByPhone: async (phone) => (phone === '13800000002' ? { userId: user.id, phone } : undefined)
        }
      })
      const confirmService = new PasswordResetConfirmService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        verifier,
        target: {
          findActiveUserById: async (userId) => (userId === user.id ? { userId, passwordHash: currentHash } : undefined),
          applyPasswordReset: async ({ passwordHash }) => {
            currentHash = passwordHash
            applied += 1
          }
        },
        passwords: security.passwords,
        db
      })
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => delivered.push(event.payload))

      await requestService.requestReset({ email: 'reset@example.com' })
      expect(delivered[0]?.channel).toBe('email')
      await expect(
        confirmService.resetPassword({ email: 'reset@example.com', code: 'bad-code', newPassword: 'new password 456' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })
      await confirmService.resetPassword({
        email: 'reset@example.com', code: delivered[0]!.code, newPassword: 'new password 456'
      })
      expect(applied).toBe(1)
      expect(await security.passwords.verify(currentHash, 'new password 456')).toBe(true)

      await requestService.requestReset({ phone: '13800000002' })
      expect(delivered[1]?.channel).toBe('sms')
      expect(delivered[1]?.code).toMatch(/^\d{6}$/)
    } finally {
      await app.stop()
    }
  })

  it('stays silent for unknown identifiers and requires exactly one identifier', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const sender = new OtpSendService({ applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined }, db, tokens, events)
      const service = new PasswordResetRequestService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        sender,
        target: {
          findActiveUserByEmail: async () => undefined,
          findActiveUserByPhone: async () => undefined
        }
      })
      await expect(service.requestReset({ email: 'nobody@example.com' })).resolves.toBeUndefined()
      await expect(service.requestReset({ email: 'a@b.co', phone: '13800000000' })).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' }
      })
      await expect(service.requestReset({})).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' }
      })
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/password-reset-services.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现两个服务**

```ts
// packages/console/src/identity/service/password-reset-request.service.ts
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpSendService } from './otp-send.service.js'

export interface PasswordResetRequestTarget {
  findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined>
  findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined>
}

export interface PasswordResetRequestServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  sender: OtpSendService
  target: PasswordResetRequestTarget
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Forgot-password request step: resolve the user and send a reset code. */
export class PasswordResetRequestService {
  constructor(private readonly options: PasswordResetRequestServiceOptions) {}

  async requestReset(input: {
    email?: string
    phone?: string
    ip?: string
    userAgent?: string
  }): Promise<void> {
    const { channel, target } = parseContactIdentifier(input)
    const user =
      channel === 'email'
        ? await this.options.target.findActiveUserByEmail(target)
        : await this.options.target.findActiveUserByPhone(target)
    if (!user) return
    const sent = await this.options.sender.sendOtp({
      purpose: 'password_reset',
      channel,
      target,
      userId: user.userId
    })
    if (!sent.issued) return
    await this.options.onAudit?.({
      action: 'PASSWORD_RESET_REQUESTED',
      success: true,
      code: 'OK',
      userId: user.userId,
      channel,
      ...(input.ip !== undefined ? { ip: input.ip } : {}),
      ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {})
    })
  }
}
```

```ts
// packages/console/src/identity/service/password-reset-confirm.service.ts
import { BusinessError, CommonCodes, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import { ConsoleCodes } from '../../shared/domain/constant/console.constants.js'
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpVerifyService } from './otp-verify.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface PasswordResetConfirmTarget {
  findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined>
  applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void>
}

export interface PasswordResetConfirmServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  verifier: OtpVerifyService
  target: PasswordResetConfirmTarget
  passwords: PasswordHasher
  db: DatabaseService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Forgot-password completion step: verify code, rotate password, revoke sessions. */
export class PasswordResetConfirmService {
  constructor(private readonly options: PasswordResetConfirmServiceOptions) {}

  async resetPassword(input: {
    email?: string
    phone?: string
    code: string
    newPassword: string
  }): Promise<void> {
    const { channel, target } = parseContactIdentifier(input)
    if (
      typeof input.newPassword !== 'string' ||
      input.newPassword.length < 8 ||
      input.newPassword.length > 128
    ) {
      throw new ValidationError(
        [{ field: 'newPassword', code: 'INVALID', message: 'password must be 8-128 characters' }],
        CommonCodes.VALIDATION_FAILED
      )
    }
    const verified = await this.options.verifier.verifyOtp({
      realm: this.options.realm,
      purpose: 'password_reset',
      channel,
      target,
      code: input.code
    })
    if (!verified?.userId) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    const user = await this.options.target.findActiveUserById(verified.userId)
    if (!user) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    if (await this.options.passwords.verify(user.passwordHash, input.newPassword)) {
      throw new BusinessError(ConsoleCodes.PASSWORD_UNCHANGED, { field: 'newPassword' })
    }
    const hash = await this.options.passwords.hash(input.newPassword)
    await this.options.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => {
        if (!(await this.options.verifier.consumeOtp(verified.otpId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        await this.options.target.applyPasswordReset({ userId: user.userId, passwordHash: hash.hash })
        await this.options.verifier.revokeActive({
          realm: this.options.realm,
          purpose: 'password_reset',
          userId: user.userId
        })
        await this.options.onAudit?.({
          action: 'PASSWORD_RESET_COMPLETED',
          success: true,
          code: 'OK',
          userId: user.userId,
          actorId: user.userId,
          targetId: user.userId,
          channel
        })
      }
    )
  }
}
```

`packages/console/src/identity/index.ts` 导出两个服务。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/password-reset-services.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/service/password-reset-request.service.ts packages/console/src/identity/service/password-reset-confirm.service.ts packages/console/src/identity/index.ts packages/console/test/password-reset-services.test.ts
git commit -m "feat(console): split password reset request and confirm services"
```

---

### Task 10: 通用绑定模板拆分为发送 / 确认两个服务

**Files:**
- Create: `packages/console/src/identity/service/contact-code.service.ts`、`contact-bind.service.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/contact-binding-services.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/contact-binding-services.test.ts
import { describe, expect, it } from 'vitest'
import type { DomainEvent, IdentityOtpSendPayload, Principal } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT } from '@comlino/base'
import { OtpSendService } from '../src/identity/service/otp-send.service.js'
import { OtpVerifyService } from '../src/identity/service/otp-verify.service.js'
import { ContactBindService } from '../src/identity/service/contact-bind.service.js'
import { ContactCodeService } from '../src/identity/service/contact-code.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

const principal: Principal = { id: 'usr_1', kind: 'user', realm: 'portal' }

describe('contact binding services', () => {
  it('requires a valid code when verification is enabled and updates the contact', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const sender = new OtpSendService({ applicationId: 'identity-test-app', realm: 'portal', onDeliveryError: () => undefined }, db, tokens, events)
      const verifier = new OtpVerifyService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens)
      const user: { userId: string; email?: string; phone?: string } = { userId: 'usr_1' }
      const target = {
        findActiveUserById: async (userId: string) => (userId === 'usr_1' ? { ...user } : undefined),
        isContactTaken: async () => false,
        updateContact: async ({ channel, target: value }: { channel: 'email' | 'sms'; target: string }) => {
          if (channel === 'email') user.email = value
          else user.phone = value
        }
      }
      const codeService = new ContactCodeService({ applicationId: 'identity-test-app', realm: 'portal', sender, target })
      const bindService = new ContactBindService({
        applicationId: 'identity-test-app', realm: 'portal', verifier, target, verificationEnabled: true, db
      })
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => delivered.push(event.payload))
      await codeService.sendCode(principal, { email: 'bind@example.com' })
      expect(delivered[0]?.purpose).toBe('bind_email')
      await expect(bindService.bind(principal, { email: 'bind@example.com' })).rejects.toMatchObject({
        status: { code: 'CONSOLE.OTP_REQUIRED' }
      })
      await expect(
        bindService.bind(principal, { email: 'bind@example.com', code: 'wrong' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })
      expect(await bindService.bind(principal, { email: 'bind@example.com', code: delivered[0]!.code })).toEqual({ bound: true })
      expect(user.email).toBe('bind@example.com')
    } finally {
      await app.stop()
    }
  })

  it('allows binding without code when verification is disabled', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const verifier = new OtpVerifyService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens)
      const user: { userId: string; phone?: string } = { userId: 'usr_1' }
      const bindService = new ContactBindService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        verifier,
        target: {
          findActiveUserById: async () => ({ userId: 'usr_1', ...(user.phone ? { phone: user.phone } : {}) }),
          isContactTaken: async () => false,
          updateContact: async ({ target }) => {
            user.phone = target
          }
        },
        verificationEnabled: false,
        db
      })
      expect(await bindService.bind(principal, { phone: '13800000004' })).toEqual({ bound: true })
      expect(user.phone).toBe('13800000004')
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/contact-binding-services.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现两个服务**

```ts
// packages/console/src/identity/service/contact-code.service.ts
import { ConflictError, NotFoundError, type IdentityOtpChannel, type Principal } from '@comlino/base'
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpSendService } from './otp-send.service.js'

export interface ContactBindingTarget {
  findActiveUserById(userId: string): Promise<{ userId: string; email?: string; phone?: string } | undefined>
  isContactTaken(input: { channel: IdentityOtpChannel; target: string; userId: string }): Promise<boolean>
  updateContact(input: { userId: string; channel: IdentityOtpChannel; target: string }): Promise<void>
}

export interface ContactCodeServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  sender: OtpSendService
  target: ContactBindingTarget
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Sends verification codes for binding an email or phone to a logged-in user. */
export class ContactCodeService {
  constructor(private readonly options: ContactCodeServiceOptions) {}

  async sendCode(
    principal: Principal,
    input: { email?: string; phone?: string }
  ): Promise<{ accepted: true }> {
    const { channel, target } = parseContactIdentifier(input)
    const user = await this.options.target.findActiveUserById(principal.id)
    if (!user) throw new NotFoundError()
    const field = channel === 'email' ? 'email' : 'phone'
    if ((channel === 'email' ? user.email : user.phone) === target) return { accepted: true }
    if (await this.options.target.isContactTaken({ channel, target, userId: principal.id })) {
      throw new ConflictError(undefined, { field })
    }
    const sent = await this.options.sender.sendOtp({
      purpose: channel === 'email' ? 'bind_email' : 'bind_phone',
      channel,
      target,
      userId: principal.id
    })
    if (sent.issued) {
      await this.options.onAudit?.({
        action: 'CONTACT_OTP_SENT',
        success: true,
        code: 'OK',
        userId: principal.id,
        channel
      })
    }
    return { accepted: true }
  }
}
```

```ts
// packages/console/src/identity/service/contact-bind.service.ts
import {
  BusinessError,
  ConflictError,
  NotFoundError,
  type IdentityOtpChannel,
  type Principal
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ConsoleCodes } from '../../shared/domain/constant/console.constants.js'
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { ContactBindingTarget } from './contact-code.service.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpVerifyService, VerifiedOtp } from './otp-verify.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface ContactBindServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  verifier: OtpVerifyService
  target: ContactBindingTarget
  verificationEnabled: boolean
  db: DatabaseService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

function bindPurpose(channel: IdentityOtpChannel): 'bind_email' | 'bind_phone' {
  return channel === 'email' ? 'bind_email' : 'bind_phone'
}

/** Verifies a binding code (when required) and updates the user's contact. */
export class ContactBindService {
  constructor(private readonly options: ContactBindServiceOptions) {}

  async bind(
    principal: Principal,
    input: { email?: string; phone?: string; code?: string }
  ): Promise<{ bound: true }> {
    const { channel, target } = parseContactIdentifier(input)
    const field = channel === 'email' ? 'email' : 'phone'
    const user = await this.options.target.findActiveUserById(principal.id)
    if (!user) throw new NotFoundError()
    if (await this.options.target.isContactTaken({ channel, target, userId: principal.id })) {
      throw new ConflictError(undefined, { field })
    }
    const purpose = bindPurpose(channel)
    let verified: VerifiedOtp | undefined
    if (this.options.verificationEnabled) {
      if (!input.code) throw new BusinessError(ConsoleCodes.OTP_REQUIRED, { field: 'code' })
      verified = await this.options.verifier.verifyOtp({
        realm: this.options.realm, purpose, channel, target, code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    } else if (input.code) {
      verified = await this.options.verifier.verifyOtp({
        realm: this.options.realm, purpose, channel, target, code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    }
    await this.options.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => {
        if (verified && !(await this.options.verifier.consumeOtp(verified.otpId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        await this.options.target.updateContact({ userId: principal.id, channel, target })
        await this.options.onAudit?.({
          action: channel === 'email' ? 'EMAIL_BOUND' : 'PHONE_BOUND',
          success: true,
          code: 'OK',
          userId: principal.id,
          actorId: principal.id,
          targetId: principal.id,
          channel
        })
      }
    )
    return { bound: true }
  }
}
```

`packages/console/src/identity/index.ts` 导出两个服务与 `ContactBindingTarget`。

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/contact-binding-services.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/service/contact-code.service.ts packages/console/src/identity/service/contact-bind.service.ts packages/console/src/identity/index.ts packages/console/test/contact-binding-services.test.ts
git commit -m "feat(console): split contact code and bind services"
```

---

### Task 11: Portal 专属仓储与小粒度服务

**Files:**
- Create: `packages/portal/src/identity/repository/{portal-registration.repository.ts,portal-contact-binding.repository.ts,portal-password-reset.repository.ts}`
- Create: `packages/portal/src/identity/service/{portal-registration-otp.service.ts,portal-registration.service.ts,portal-contact-code.service.ts,portal-contact-bind.service.ts,portal-password-reset-request.service.ts,portal-password-reset-confirm.service.ts}`
- Test: `packages/portal/test/identity-otp-services.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/portal/test/identity-otp-services.test.ts
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { SecurityService } from '@comlino/core/security'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
import { createPortalPreset } from '@comlino/portal'
import type {
  IdentityService,
  OtpSendService,
  OtpVerifyService
} from '@comlino/console'
import { PortalRegistrationOtpService } from '../src/identity/service/portal-registration-otp.service.js'
import { PortalRegistrationService } from '../src/identity/service/portal-registration.service.js'
import { PortalContactCodeService } from '../src/identity/service/portal-contact-code.service.js'
import { PortalContactBindService } from '../src/identity/service/portal-contact-bind.service.js'
import { PortalPasswordResetRequestService } from '../src/identity/service/portal-password-reset-request.service.js'
import { PortalPasswordResetConfirmService } from '../src/identity/service/portal-password-reset-confirm.service.js'

const dirs: string[] = []
const KEY = Buffer.alloc(32, 51).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 52).toString('base64')
const APP_ID = 'portal-otp-services'
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function startPortal(verificationEnabled: boolean) {
  const root = await mkdtemp(join(tmpdir(), 'comlino-portal-otp-'))
  dirs.push(root)
  const yamlRoot = join(root, 'yaml')
  await mkdir(join(yamlRoot, 'pages'), { recursive: true })
  await writeFile(join(yamlRoot, 'pages', 'home.page.yaml'), "dsl: '1.0'\npage:\n  id: personal.home\nbody:\n  type: Page\n")
  await writeFile(join(yamlRoot, 'sitemap.yaml'), "pages:\n  - id: personal.home\n    path: /\n")
  const config: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: { driver: 'sqlite', connection: { filename: ':memory:' }, options: { journalMode: 'DELETE', busyTimeoutMs: 0 } },
    web: { enabled: true, mode: 'development', resourceRoot: yamlRoot, publicRoot: join(root, 'public'), hmr: false, modules: [] },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny', requireAccessDeclaration: true, csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY', masking: true, otp: { enabled: verificationEnabled }
    }
  }
  const preset = createPortalPreset({ applicationId: APP_ID, profile: 'personal', listen: false })
  const app = new ComlinoApplication({
    applicationId: APP_ID, realm: 'portal', target: 'portal',
    config: new ConfigService(config, root),
    sources: [preset.source], components: preset.components,
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: preset.entities }
    }
  })
  await app.start()
  const security = app.ctx.get('security') as SecurityService
  return {
    app,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    identity: app.ctx.get('identity') as IdentityService,
    sender: app.ctx.get('identityOtpSender') as OtpSendService,
    verifier: app.ctx.get('identityOtpVerify') as OtpVerifyService,
    passwords: security.passwords
  }
}

describe('Portal identity OTP services', () => {
  it('registers with email verification, binds contacts and resets password', async () => {
    const { app, db, events, identity, sender, verifier, passwords } = await startPortal(true)
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => delivered.push(event.payload))
      const registrationOtp = new PortalRegistrationOtpService({ applicationId: APP_ID, db, sender })
      const registration = new PortalRegistrationService({
        applicationId: APP_ID, db, identity, verifier, verificationEnabled: true
      })
      await registrationOtp.requestOtp({ email: 'new@example.com' })
      expect(delivered[0]?.purpose).toBe('register')
      const user = await registration.register({
        email: 'new@example.com', password: 'correct horse battery', code: delivered[0]!.code
      })
      expect(user.contactBindingRequired).toBe(true)

      const contactCode = new PortalContactCodeService({ applicationId: APP_ID, db, sender })
      const contactBind = new PortalContactBindService({
        applicationId: APP_ID, db, verifier, verificationEnabled: true
      })
      const principal = { id: user.id, kind: 'user' as const, realm: 'portal' as const }
      await contactCode.sendCode(principal, { phone: '13800000010' })
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.purpose).toBe('bind_phone')
      await contactBind.bind(principal, { phone: '13800000010', code: bindEvent.code })
      const profile = await identity.me(principal)
      expect(profile.phone).toBe('13800000010')
      expect(profile.contactBindingRequired).toBe(false)

      const resetRequest = new PortalPasswordResetRequestService({ applicationId: APP_ID, db, sender })
      const resetConfirm = new PortalPasswordResetConfirmService({
        applicationId: APP_ID, db, verifier, passwords
      })
      await resetRequest.requestReset({ phone: '13800000010' })
      const resetEvent = delivered.at(-1)!
      await resetConfirm.resetPassword({
        phone: '13800000010', code: resetEvent.code, newPassword: 'new password 456'
      })
      await expect(
        identity.login({ username: 'new@example.com', password: 'correct horse battery' })
      ).rejects.toBeDefined()
      expect((await identity.login({ username: 'new@example.com', password: 'new password 456' })).user.id).toBe(user.id)
    } finally {
      await app.stop()
    }
  })

  it('requires exactly one identifier and rejects taken registration targets', async () => {
    const { app, db, identity, sender, verifier } = await startPortal(true)
    try {
      const registrationOtp = new PortalRegistrationOtpService({ applicationId: APP_ID, db, sender })
      const registration = new PortalRegistrationService({
        applicationId: APP_ID, db, identity, verifier, verificationEnabled: true
      })
      await expect(registrationOtp.requestOtp({})).rejects.toMatchObject({ status: { code: 'COMMON.VALIDATION_FAILED' } })
      await identity.register({ email: 'taken@example.com', password: 'correct horse battery' })
      await expect(registrationOtp.requestOtp({ email: 'taken@example.com' })).rejects.toMatchObject({ args: { field: 'email' } })
      await expect(
        registration.register({ email: 'fresh@example.com', password: 'correct horse battery' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_REQUIRED' } })
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/portal/test/identity-otp-services.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 Portal 仓储**

```ts
// packages/portal/src/identity/repository/portal-registration.repository.ts
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel } from '@comlino/base'
import { PortalUserEntity } from '@comlino/console'

/** Portal registration availability checks backed by ptl_user. */
export class PortalRegistrationRepository {
  private readonly users: BoundaryRepository<PortalUserEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(PortalUserEntity, { applicationId })
  }

  async isIdentifierTaken(input: { channel: IdentityOtpChannel; target: string }): Promise<boolean> {
    const contact = input.channel === 'email'
      ? { emailNormalized: input.target }
      : { phoneNormalized: input.target }
    if (await this.users.findOne(contact)) return true
    return (await this.users.findOne({ usernameNormalized: input.target })) !== null
  }
}
```

```ts
// packages/portal/src/identity/repository/portal-contact-binding.repository.ts
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel } from '@comlino/base'
import { PortalUserEntity, type ContactBindingTarget } from '@comlino/console'

/** Portal contact-binding target backed by ptl_user. */
export class PortalContactBindingRepository implements ContactBindingTarget {
  private readonly users: BoundaryRepository<PortalUserEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(PortalUserEntity, { applicationId })
  }

  async findActiveUserById(userId: string) {
    const user = await this.users.findOne({ userId, status: 'ACTIVE' })
    if (!user) return undefined
    return {
      userId: user.userId,
      ...(user.emailNormalized !== undefined ? { email: user.emailNormalized } : {}),
      ...(user.phoneNormalized !== undefined ? { phone: user.phoneNormalized } : {})
    }
  }

  async isContactTaken(input: { channel: IdentityOtpChannel; target: string; userId: string }): Promise<boolean> {
    const where = input.channel === 'email'
      ? { emailNormalized: input.target }
      : { phoneNormalized: input.target }
    const existing = await this.users.findOne(where)
    return existing !== null && existing.userId !== input.userId
  }

  async updateContact(input: { userId: string; channel: IdentityOtpChannel; target: string }): Promise<void> {
    await this.users.nativeUpdate(
      { userId: input.userId },
      input.channel === 'email' ? { emailNormalized: input.target } : { phoneNormalized: input.target }
    )
  }
}
```

```ts
// packages/portal/src/identity/repository/portal-password-reset.repository.ts
import { NotFoundError } from '@comlino/base'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import {
  PortalUserEntity,
  type PasswordResetConfirmTarget,
  type PasswordResetRequestTarget
} from '@comlino/console'
import { PortalCredentialEntity } from '../domain/entity/portal-credential.entity.js'
import { PortalSessionEntity } from '../domain/entity/portal-session.entity.js'

/** Portal realm password reset target backed by ptl_* tables. */
export class PortalPasswordResetRepository implements PasswordResetRequestTarget, PasswordResetConfirmTarget {
  private readonly users: BoundaryRepository<PortalUserEntity>
  private readonly credentials: BoundaryRepository<PortalCredentialEntity>
  private readonly sessions: BoundaryRepository<PortalSessionEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(PortalUserEntity, { applicationId })
    this.credentials = db.boundaryRepository(PortalCredentialEntity, { applicationId })
    this.sessions = db.boundaryRepository(PortalSessionEntity, {})
  }

  async findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined> {
    const user = await this.users.findOne({ emailNormalized: email, status: 'ACTIVE' })
    if (!user) return undefined
    const credential = await this.credentials.findOne({ userId: user.userId, type: 'password', status: 'ACTIVE' })
    return credential ? { userId: user.userId, email } : undefined
  }

  async findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined> {
    const user = await this.users.findOne({ phoneNormalized: phone, status: 'ACTIVE' })
    if (!user) return undefined
    const credential = await this.credentials.findOne({ userId: user.userId, type: 'password', status: 'ACTIVE' })
    return credential ? { userId: user.userId, phone } : undefined
  }

  async findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined> {
    const user = await this.users.findOne({ userId, status: 'ACTIVE' })
    if (!user) return undefined
    const credential = await this.credentials.findOne({ userId, type: 'password', status: 'ACTIVE' })
    return credential ? { userId, passwordHash: credential.secretHash } : undefined
  }

  async applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void> {
    const credential = await this.credentials.findOne({ userId: input.userId, type: 'password' })
    if (!credential) throw new NotFoundError()
    await this.credentials.nativeUpdate(
      { credentialId: credential.credentialId },
      { secretHash: input.passwordHash, expiresAt: null }
    )
    await this.users.nativeUpdate({ userId: input.userId }, { passwordChangeRequired: false })
    await this.sessions.nativeUpdate({ userId: input.userId, revokedAt: null }, { revokedAt: new Date() })
  }
}
```

- [ ] **Step 4: 实现 6 个 Portal 小服务**

```ts
// packages/portal/src/identity/service/portal-registration-otp.service.ts
import { ConflictError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import {
  type IdentityAuditEvent,
  type OtpSendService,
  parseContactIdentifier
} from '@comlino/console'
import { PortalRegistrationRepository } from '../repository/portal-registration.repository.js'

export interface PortalRegistrationOtpServiceOptions {
  applicationId: string
  db: DatabaseService
  sender: OtpSendService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal self-registration OTP request policy. */
export class PortalRegistrationOtpService {
  private readonly repository: PortalRegistrationRepository

  constructor(private readonly options: PortalRegistrationOtpServiceOptions) {
    this.repository = new PortalRegistrationRepository(options.db, options.applicationId)
  }

  async requestOtp(input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    const { channel, target } = parseContactIdentifier(input)
    if (await this.repository.isIdentifierTaken({ channel, target })) {
      throw new ConflictError(undefined, { field: channel === 'email' ? 'email' : 'phone' })
    }
    const sent = await this.options.sender.sendOtp({ purpose: 'register', channel, target })
    if (sent.issued) {
      await this.options.onAudit?.({
        action: 'REGISTER_OTP_SENT',
        success: true,
        code: 'OK',
        channel
      })
    }
    return { accepted: true }
  }
}
```

```ts
// packages/portal/src/identity/service/portal-registration.service.ts
import { BusinessError, CommonCodes, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import {
  ConsoleCodes,
  type IdentityAuditEvent,
  type IdentityService,
  type OtpVerifyService,
  type RegistrationInput,
  identityServiceContext,
  parseContactIdentifier
} from '@comlino/console'

export interface PortalRegistrationServiceOptions {
  applicationId: string
  db: DatabaseService
  identity: IdentityService
  verifier: OtpVerifyService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal self-registration: consumes a register OTP when verification is enabled. */
export class PortalRegistrationService {
  constructor(private readonly options: PortalRegistrationServiceOptions) {}

  async register(input: RegistrationInput & { code?: string }) {
    const emailInput = typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
    const phoneInput = typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
    if (emailInput !== undefined && phoneInput !== undefined) {
      throw new ValidationError(
        [{ field: 'email', code: 'INVALID', message: 'provide at most one of email or phone' }],
        CommonCodes.VALIDATION_FAILED
      )
    }
    let verifiedId: string | undefined
    if (this.options.verificationEnabled && (emailInput !== undefined || phoneInput !== undefined)) {
      const contact = parseContactIdentifier({
        ...(emailInput !== undefined ? { email: emailInput } : {}),
        ...(phoneInput !== undefined ? { phone: phoneInput } : {})
      })
      if (!input.code) throw new BusinessError(ConsoleCodes.OTP_REQUIRED, { field: 'code' })
      const verified = await this.options.verifier.verifyOtp({
        realm: 'portal',
        purpose: 'register',
        channel: contact.channel,
        target: contact.target,
        code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
      verifiedId = verified.otpId
    }
    if (verifiedId === undefined) return this.options.identity.register(input)
    return this.options.db.transaction(
      identityServiceContext(this.options.applicationId, 'portal'),
      async () => {
        if (!(await this.options.verifier.consumeOtp(verifiedId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        return this.options.identity.register(input)
      }
    )
  }
}
```

```ts
// packages/portal/src/identity/service/portal-contact-code.service.ts
import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ContactCodeService, type IdentityAuditEvent, type OtpSendService } from '@comlino/console'
import { PortalContactBindingRepository } from '../repository/portal-contact-binding.repository.js'

export interface PortalContactCodeServiceOptions {
  applicationId: string
  db: DatabaseService
  sender: OtpSendService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal contact-binding code sender (ptl_user). */
export class PortalContactCodeService {
  private readonly service: ContactCodeService

  constructor(options: PortalContactCodeServiceOptions) {
    this.service = new ContactCodeService({
      applicationId: options.applicationId,
      realm: 'portal',
      sender: options.sender,
      target: new PortalContactBindingRepository(options.db, options.applicationId),
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  sendCode(principal: Principal, input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    return this.service.sendCode(principal, input)
  }
}
```

```ts
// packages/portal/src/identity/service/portal-contact-bind.service.ts
import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ContactBindService, type IdentityAuditEvent, type OtpVerifyService } from '@comlino/console'
import { PortalContactBindingRepository } from '../repository/portal-contact-binding.repository.js'

export interface PortalContactBindServiceOptions {
  applicationId: string
  db: DatabaseService
  verifier: OtpVerifyService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal contact binding confirmation (ptl_user). */
export class PortalContactBindService {
  private readonly service: ContactBindService

  constructor(options: PortalContactBindServiceOptions) {
    this.service = new ContactBindService({
      applicationId: options.applicationId,
      realm: 'portal',
      verifier: options.verifier,
      target: new PortalContactBindingRepository(options.db, options.applicationId),
      verificationEnabled: options.verificationEnabled,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  bind(
    principal: Principal,
    input: { email?: string; phone?: string; code?: string }
  ): Promise<{ bound: true }> {
    return this.service.bind(principal, input)
  }
}
```

```ts
// packages/portal/src/identity/service/portal-password-reset-request.service.ts
import type { DatabaseService } from '@comlino/core/database'
import {
  PasswordResetRequestService,
  type IdentityAuditEvent,
  type OtpSendService
} from '@comlino/console'
import { PortalPasswordResetRepository } from '../repository/portal-password-reset.repository.js'

export interface PortalPasswordResetRequestServiceOptions {
  applicationId: string
  db: DatabaseService
  sender: OtpSendService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal forgot-password request step (ptl_*). */
export class PortalPasswordResetRequestService {
  private readonly service: PasswordResetRequestService

  constructor(options: PortalPasswordResetRequestServiceOptions) {
    this.service = new PasswordResetRequestService({
      applicationId: options.applicationId,
      realm: 'portal',
      sender: options.sender,
      target: new PortalPasswordResetRepository(options.db, options.applicationId),
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void> {
    return this.service.requestReset(input)
  }
}
```

```ts
// packages/portal/src/identity/service/portal-password-reset-confirm.service.ts
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import {
  PasswordResetConfirmService,
  type IdentityAuditEvent,
  type OtpVerifyService
} from '@comlino/console'
import { PortalPasswordResetRepository } from '../repository/portal-password-reset.repository.js'

export interface PortalPasswordResetConfirmServiceOptions {
  applicationId: string
  db: DatabaseService
  verifier: OtpVerifyService
  passwords: PasswordHasher
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal forgot-password confirmation step (ptl_*). */
export class PortalPasswordResetConfirmService {
  private readonly service: PasswordResetConfirmService

  constructor(options: PortalPasswordResetConfirmServiceOptions) {
    this.service = new PasswordResetConfirmService({
      applicationId: options.applicationId,
      realm: 'portal',
      verifier: options.verifier,
      target: new PortalPasswordResetRepository(options.db, options.applicationId),
      passwords: options.passwords,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  resetPassword(input: { email?: string; phone?: string; code: string; newPassword: string }): Promise<void> {
    return this.service.resetPassword(input)
  }
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `pnpm vitest run packages/portal/test/identity-otp-services.test.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/portal/src/identity/repository packages/portal/src/identity/service packages/portal/test/identity-otp-services.test.ts
git commit -m "feat(portal): add granular identity OTP realm services"
```

---

### Task 12: Portal 端点、schema 与组件装配

**Files:**
- Modify: `packages/portal/src/identity/domain/request/identity.schema.ts`、`packages/portal/src/identity/endpoint/{create-registration.endpoint.ts,register-identity-endpoints.ts}`、`packages/portal/src/component.ts`
- Create: 5 个 endpoint 文件
- Test: `packages/portal/test/identity-otp-http.test.ts`

- [ ] **Step 0: 准备 Portal 测试 helper**

Run:

```bash
mkdir -p packages/portal/test/support
cp packages/console/test/support/identity-test-app.ts packages/portal/test/support/identity-test-app.ts
```

- [ ] **Step 1: 写失败 HTTP 测试**

```ts
// packages/portal/test/identity-otp-http.test.ts
import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
import type { EventBus } from '@comlino/core/events'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('portal identity OTP endpoints', () => {
  it('registers, binds and resets through public/authenticated HTTP endpoints', async () => {
    const { app, server, events } = await startIdentityTestApp({ otp: { enabled: true } })
    try {
      const delivered: IdentityOtpSendPayload[] = []
      ;(events as EventBus).subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const otp = await server.inject({ method: 'POST', url: '/api/auth/register/otp', payload: { email: 'http@example.com' } })
      expect(otp.statusCode).toBe(200)
      expect(otp.json().data).toEqual({ accepted: true })
      expect(delivered[0]?.purpose).toBe('register')

      const missing = await server.inject({
        method: 'POST', url: '/api/auth/register',
        payload: { email: 'http@example.com', password: 'correct horse battery' }
      })
      expect(missing.statusCode).toBe(400)
      expect(missing.json().code).toBe('CONSOLE.OTP_REQUIRED')

      const registered = await server.inject({
        method: 'POST', url: '/api/auth/register',
        payload: { email: 'http@example.com', password: 'correct horse battery', code: delivered[0]!.code }
      })
      expect(registered.statusCode).toBe(201)
      expect(registered.json().data.contactBindingRequired).toBe(true)

      const login = await server.inject({
        method: 'POST', url: '/api/auth/login',
        payload: { username: 'http@example.com', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string

      const anonymous = await server.inject({ method: 'POST', url: '/api/auth/contact/otp', payload: { phone: '13800000020' } })
      expect(anonymous.statusCode).toBe(401)

      const bindOtp = await server.inject({
        method: 'POST', url: '/api/auth/contact/otp',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '138 0000 0020' }
      })
      expect(bindOtp.statusCode).toBe(200)
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.purpose).toBe('bind_phone')
      const bound = await server.inject({
        method: 'POST', url: '/api/auth/contact/bind',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '138 0000 0020', code: bindEvent.code }
      })
      expect(bound.statusCode).toBe(200)
      expect(bound.json().data).toEqual({ bound: true })

      const forgotUnknown = await server.inject({
        method: 'POST', url: '/api/auth/password/forgot', payload: { email: 'nobody@example.com' }
      })
      expect(forgotUnknown.statusCode).toBe(200)
      const forgot = await server.inject({
        method: 'POST', url: '/api/auth/password/forgot', payload: { phone: '13800000020' }
      })
      expect(forgot.statusCode).toBe(200)
      const resetEvent = delivered.at(-1)!
      expect(resetEvent.purpose).toBe('password_reset')
      expect(resetEvent.channel).toBe('sms')
      const reset = await server.inject({
        method: 'POST', url: '/api/auth/password/reset',
        payload: { phone: '13800000020', code: resetEvent.code, newPassword: 'new password 456' }
      })
      expect(reset.statusCode).toBe(200)
      expect(reset.json().data).toEqual({ reset: true })
      expect(
        (await server.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${token}` } })).statusCode
      ).toBe(401)
      expect(
        (await server.inject({
          method: 'POST', url: '/api/auth/login',
          payload: { username: 'http@example.com', password: 'new password 456' }
        })).statusCode
      ).toBe(200)
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/portal/test/identity-otp-http.test.ts`
Expected: FAIL（端点 404）。

- [ ] **Step 3: 更新 schema 与端点**

`identity.schema.ts` 修改 `REGISTER_SCHEMA`（`required: ['password']`，加入 `phone`、`code`，username 改为可选）并新增 `CONTACT_OTP_SCHEMA`、`CONTACT_BIND_SCHEMA`、`PASSWORD_FORGOT_SCHEMA`、`PASSWORD_RESET_SCHEMA`：

```ts
export const REGISTER_SCHEMA = {
  type: 'object',
  required: ['password'],
  properties: {
    username: { type: 'string', minLength: 3 },
    password: { type: 'string', minLength: 8, maxLength: 128 },
    displayName: { type: 'string' },
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    code: { type: 'string', minLength: 6, maxLength: 128 },
    locale: { type: 'string' },
    timezone: { type: 'string' }
  },
  additionalProperties: false
}

export const CONTACT_OTP_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 }
  },
  additionalProperties: false
}

export const CONTACT_BIND_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    code: { type: 'string', minLength: 6, maxLength: 128 }
  },
  additionalProperties: false
}

export const PASSWORD_FORGOT_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 }
  },
  additionalProperties: false
}

export const PASSWORD_RESET_SCHEMA = {
  type: 'object',
  required: ['code', 'newPassword'],
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    code: { type: 'string', minLength: 6, maxLength: 128 },
    newPassword: { type: 'string', minLength: 8, maxLength: 128 }
  },
  additionalProperties: false
}
```

新增端点文件（每个文件一个路由，均含 `summary`/`tags`，结构与现有端点一致）：

```ts
// packages/portal/src/identity/endpoint/request-registration-otp.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalRegistrationOtpService } from '../service/portal-registration-otp.service.js'
import { CONTACT_OTP_SCHEMA } from '../domain/request/identity.schema.js'

export function registerRequestRegistrationOtpEndpoint(api: ApiRegistry, registrationOtp: PortalRegistrationOtpService): void {
  api.register({
    id: 'identity.auth.register.otp',
    method: 'POST',
    path: '/api/auth/register/otp',
    summary: 'Send registration verification code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: CONTACT_OTP_SCHEMA },
    handler: async (request) => registrationOtp.requestOtp(request.body as { email?: string; phone?: string })
  })
}
```

```ts
// packages/portal/src/identity/endpoint/request-contact-otp.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalContactCodeService } from '../service/portal-contact-code.service.js'
import { CONTACT_OTP_SCHEMA } from '../domain/request/identity.schema.js'

export function registerRequestContactOtpEndpoint(api: ApiRegistry, contactCode: PortalContactCodeService): void {
  api.register({
    id: 'identity.auth.contact.otp',
    method: 'POST',
    path: '/api/auth/contact/otp',
    summary: 'Send contact binding verification code',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    schema: { body: CONTACT_OTP_SCHEMA },
    handler: async (request) =>
      contactCode.sendCode(request.context.principal, request.body as { email?: string; phone?: string })
  })
}
```

```ts
// packages/portal/src/identity/endpoint/bind-contact.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalContactBindService } from '../service/portal-contact-bind.service.js'
import { CONTACT_BIND_SCHEMA } from '../domain/request/identity.schema.js'

export function registerBindContactEndpoint(api: ApiRegistry, contactBind: PortalContactBindService): void {
  api.register({
    id: 'identity.auth.contact.bind',
    method: 'POST',
    path: '/api/auth/contact/bind',
    summary: 'Verify and bind email or phone',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    schema: { body: CONTACT_BIND_SCHEMA },
    handler: async (request) =>
      contactBind.bind(request.context.principal, request.body as { email?: string; phone?: string; code?: string })
  })
}
```

```ts
// packages/portal/src/identity/endpoint/request-password-reset.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalPasswordResetRequestService } from '../service/portal-password-reset-request.service.js'
import { PASSWORD_FORGOT_SCHEMA } from '../domain/request/identity.schema.js'

export function registerRequestPasswordResetEndpoint(api: ApiRegistry, passwordResetRequest: PortalPasswordResetRequestService): void {
  api.register({
    id: 'identity.auth.password.forgot',
    method: 'POST',
    path: '/api/auth/password/forgot',
    summary: 'Request password reset code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: PASSWORD_FORGOT_SCHEMA },
    handler: async (request) => {
      const body = request.body as { email?: string; phone?: string }
      await passwordResetRequest.requestReset({ ...body, ip: request.context.ip, userAgent: request.context.userAgent })
      return { accepted: true }
    }
  })
}
```

```ts
// packages/portal/src/identity/endpoint/reset-password-by-code.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalPasswordResetConfirmService } from '../service/portal-password-reset-confirm.service.js'
import { PASSWORD_RESET_SCHEMA } from '../domain/request/identity.schema.js'

export function registerResetPasswordByCodeEndpoint(api: ApiRegistry, passwordResetConfirm: PortalPasswordResetConfirmService): void {
  api.register({
    id: 'identity.auth.password.reset',
    method: 'POST',
    path: '/api/auth/password/reset',
    summary: 'Reset password with email or sms code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: PASSWORD_RESET_SCHEMA },
    handler: async (request) => {
      const body = request.body as { email?: string; phone?: string; code: string; newPassword: string }
      await passwordResetConfirm.resetPassword(body)
      return { reset: true }
    }
  })
}
```

`create-registration.endpoint.ts` 改为接收 `registration: PortalRegistrationService`，handler 调用 `registration.register(request.body as RegistrationInput & { code?: string })`。

`register-identity-endpoints.ts`：options 增加 `registrationOtp?: PortalRegistrationOtpService`、`registration?: PortalRegistrationService`、`contactCode?: PortalContactCodeService`、`contactBind?: PortalContactBindService`、`passwordResetRequest?: PortalPasswordResetRequestService`、`passwordResetConfirm?: PortalPasswordResetConfirmService`；注册全部新端点并替换注册端点调用；其余现有端点保持。

- [ ] **Step 4: 装配 Portal 组件**

`packages/portal/src/component.ts`：
- 导入 6 个 Portal 服务与 `type IdentityAuditEvent, type OtpSendService, type OtpVerifyService`（来自 `@comlino/console`）。
- `portal.endpoints` 的 `inject` 增加 `'identityOtpSender'`、`'identityOtpVerify'`。
- `apply` 中构造并通过 `registerIdentityEndpoints` 传入：

```ts
      const db = ctx.get('database') as DatabaseService
      const identity = ctx.get('identity') as IdentityService
      const sender = ctx.get('identityOtpSender') as OtpSendService
      const verifier = ctx.get('identityOtpVerify') as OtpVerifyService
      const security = ctx.get('security') as SecurityService
      const audit = ctx.get('audit') as AuditService
      const verificationEnabled = config.config.security?.otp?.enabled === true
      const onAudit = async (event: IdentityAuditEvent): Promise<void> => {
        await audit.record({
          actorId: event.actorId ?? event.userId ?? 'anonymous',
          action: event.action,
          resource: 'identity.auth',
          ...(event.targetId !== undefined ? { targetId: event.targetId } : {}),
          scopeKey: 'system',
          code: event.code,
          success: event.success
        })
      }
      const passwordResetRequest = new PortalPasswordResetRequestService({
        applicationId: options.applicationId, db, sender, onAudit
      })
      const passwordResetConfirm = new PortalPasswordResetConfirmService({
        applicationId: options.applicationId, db, verifier, passwords: security.passwords, onAudit
      })
      const contactCode = new PortalContactCodeService({
        applicationId: options.applicationId, db, sender, onAudit
      })
      const contactBind = new PortalContactBindService({
        applicationId: options.applicationId, db, verifier, verificationEnabled, onAudit
      })
      const registrationOtp = new PortalRegistrationOtpService({
        applicationId: options.applicationId, db, sender, onAudit
      })
      const registration = new PortalRegistrationService({
        applicationId: options.applicationId, db, identity, verifier, verificationEnabled, onAudit
      })
      registerIdentityEndpoints(api, identity, {
        iam, cookie, tenants, db,
        passwordResetRequest, passwordResetConfirm, contactCode, contactBind, registrationOtp, registration
      })
```

- [ ] **Step 5: 运行测试确认通过**

Run: `pnpm vitest run packages/portal/test/identity-otp-http.test.ts packages/portal/test/identity-otp-services.test.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/portal/src/identity packages/portal/src/component.ts packages/portal/test/identity-otp-http.test.ts packages/portal/test/support
git commit -m "feat(portal): wire identity OTP endpoints"
```

---

### Task 13: Admin 专属仓储、小粒度服务、端点与装配

**Files:**
- Create: `packages/admin/src/identity/repository/{admin-contact-binding.repository.ts,admin-password-reset.repository.ts}`
- Create: `packages/admin/src/identity/service/{admin-contact-code,admin-contact-bind,admin-password-reset-request,admin-password-reset-confirm}.service.ts`
- Create: `packages/admin/src/identity/endpoint/{request-contact-otp,bind-contact,request-password-reset,reset-password-by-code}.endpoint.ts`
- Modify: `packages/admin/src/identity/service/admin-user.service.ts`、`packages/admin/src/identity/domain/request/identity.schema.ts`、`packages/admin/src/identity/endpoint/register-identity-endpoints.ts`、`packages/admin/src/component.ts`
- Test: `packages/admin/test/identity-otp.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/admin/test/identity-otp.test.ts
import { describe, expect, it } from 'vitest'
import type { RequestContext } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import {
  consoleEntities,
  type IamService,
  type IdentityService,
  type OtpSendService,
  type OtpVerifyService
} from '@comlino/console'
import { adminContributionSource, adminRealmEntities, createAdminComponents } from '@comlino/admin'
import { AdminUserService } from '../src/identity/service/admin-user.service.js'

const APP_ID = 'admin-otp-test'
const KEY = Buffer.alloc(32, 61).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 62).toString('base64')

async function startAdmin(otpEnabled: boolean) {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, name: 'Admin', realm: 'admin', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: { driver: 'sqlite', connection: { filename: ':memory:' }, options: { journalMode: 'DELETE', busyTimeoutMs: 0 } },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny', requireAccessDeclaration: true, csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY', masking: true, otp: { enabled: otpEnabled }
    }
  }
  const app = new ComlinoApplication({
    applicationId: APP_ID, realm: 'admin', target: 'admin',
    config: new ConfigService(value, process.cwd()),
    sources: [adminContributionSource({ workspace: false, project: false })],
    components: [
      ...createAdminComponents({ applicationId: APP_ID, capabilities: { workspace: false, project: false } }),
      apiComponent(),
      httpComponent({
        listen: false,
        after: ['adminEndpoints', 'identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
        authorizationService: 'iam', authService: 'identity', auditService: 'audit'
      })
    ],
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: {
        memory: true, createSchema: true,
        entities: consoleEntities('admin', adminRealmEntities, { workspace: false, project: false })
      }
    }
  })
  await app.start()
  return {
    app,
    server: app.ctx.get('http') as HttpServer,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    identity: app.ctx.get('identity') as IdentityService,
    sender: app.ctx.get('identityOtpSender') as OtpSendService,
    verifier: app.ctx.get('identityOtpVerify') as OtpVerifyService
  }
}

describe('Admin identity OTP', () => {
  it('binds contact and resets password against adm tables', async () => {
    const { app, server, events, identity } = await startAdmin(true)
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => delivered.push(event.payload))
      const admin = await identity.register({ username: 'admin-user', email: 'admin@example.com', password: 'correct horse battery' })
      const login = await server.inject({
        method: 'POST', url: '/api/auth/login',
        payload: { username: 'admin-user', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string

      const otpRes = await server.inject({
        method: 'POST', url: '/api/auth/contact/otp',
        headers: { authorization: `Bearer ${token}` }, payload: { phone: '13800000030' }
      })
      expect(otpRes.statusCode).toBe(200)
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.realm).toBe('admin')
      const bind = await server.inject({
        method: 'POST', url: '/api/auth/contact/bind',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '13800000030', code: bindEvent.code }
      })
      expect(bind.statusCode).toBe(200)

      const forgot = await server.inject({
        method: 'POST', url: '/api/auth/password/forgot', payload: { phone: '13800000030' }
      })
      expect(forgot.statusCode).toBe(200)
      const resetEvent = delivered.at(-1)!
      expect(resetEvent.realm).toBe('admin')
      const reset = await server.inject({
        method: 'POST', url: '/api/auth/password/reset',
        payload: { phone: '13800000030', code: resetEvent.code, newPassword: 'new password 456' }
      })
      expect(reset.statusCode).toBe(200)
      await expect(identity.login({ username: 'admin-user', password: 'correct horse battery' })).rejects.toBeDefined()
      expect((await identity.login({ username: 'admin-user', password: 'new password 456' })).user.id).toBe(admin.id)
    } finally {
      await app.stop()
    }
  })

  it('creates admin users with phone through AdminUserService', async () => {
    const { app, identity } = await startAdmin(false)
    try {
      const db = app.ctx.get('database') as DatabaseService
      const iam = app.ctx.get('iam') as IamService
      const service = new AdminUserService({ identity, iam, db })
      const actor: RequestContext = {
        applicationId: APP_ID,
        realm: 'admin',
        requestId: 'test-request',
        traceId: 'test-trace',
        principal: { id: 'usr_actor', kind: 'user', realm: 'admin', scopeKey: 'system' },
        scope: { type: 'system' },
        locale: 'en-US',
        timezone: 'UTC'
      }
      const created = await service.createUser(actor, {
        username: 'created-admin', password: 'correct horse battery', phone: '13800000031'
      })
      expect(created.phone).toBe('13800000031')
      await expect(
        service.createUser(actor, {
          username: 'created-admin-2', password: 'correct horse battery', phone: '13800000031'
        })
      ).rejects.toMatchObject({ args: { field: 'phone' } })
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/admin/test/identity-otp.test.ts`
Expected: FAIL。

- [ ] **Step 3: 实现 Admin 仓储**

`admin-contact-binding.repository.ts` 与 Portal `PortalContactBindingRepository` 相同，但使用 `AdminUserEntity`（从 `../domain/entity/admin-user.entity.js` 导入）。

`admin-password-reset.repository.ts` 与 Portal `PortalPasswordResetRepository` 相同，但导入 `AdminUserEntity/AdminCredentialEntity/AdminSessionEntity` 并从 `../domain/entity/*.entity.js` 引用。

- [ ] **Step 4: 实现 4 个 Admin 小服务**

每个都是对应 console 模板的薄封装，realm 为 `'admin'`：

```ts
// packages/admin/src/identity/service/admin-contact-code.service.ts
import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ContactCodeService, type IdentityAuditEvent, type OtpSendService } from '@comlino/console'
import { AdminContactBindingRepository } from '../repository/admin-contact-binding.repository.js'

export interface AdminContactCodeServiceOptions {
  applicationId: string
  db: DatabaseService
  sender: OtpSendService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

export class AdminContactCodeService {
  private readonly service: ContactCodeService

  constructor(options: AdminContactCodeServiceOptions) {
    this.service = new ContactCodeService({
      applicationId: options.applicationId,
      realm: 'admin',
      sender: options.sender,
      target: new AdminContactBindingRepository(options.db, options.applicationId),
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  sendCode(principal: Principal, input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    return this.service.sendCode(principal, input)
  }
}
```

```ts
// packages/admin/src/identity/service/admin-contact-bind.service.ts
import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { ContactBindService, type IdentityAuditEvent, type OtpVerifyService } from '@comlino/console'
import { AdminContactBindingRepository } from '../repository/admin-contact-binding.repository.js'

export interface AdminContactBindServiceOptions {
  applicationId: string
  db: DatabaseService
  verifier: OtpVerifyService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

export class AdminContactBindService {
  private readonly service: ContactBindService

  constructor(options: AdminContactBindServiceOptions) {
    this.service = new ContactBindService({
      applicationId: options.applicationId,
      realm: 'admin',
      verifier: options.verifier,
      target: new AdminContactBindingRepository(options.db, options.applicationId),
      verificationEnabled: options.verificationEnabled,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  bind(
    principal: Principal,
    input: { email?: string; phone?: string; code?: string }
  ): Promise<{ bound: true }> {
    return this.service.bind(principal, input)
  }
}
```

```ts
// packages/admin/src/identity/service/admin-password-reset-request.service.ts
import type { DatabaseService } from '@comlino/core/database'
import {
  PasswordResetRequestService,
  type IdentityAuditEvent,
  type OtpSendService
} from '@comlino/console'
import { AdminPasswordResetRepository } from '../repository/admin-password-reset.repository.js'

export interface AdminPasswordResetRequestServiceOptions {
  applicationId: string
  db: DatabaseService
  sender: OtpSendService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

export class AdminPasswordResetRequestService {
  private readonly service: PasswordResetRequestService

  constructor(options: AdminPasswordResetRequestServiceOptions) {
    this.service = new PasswordResetRequestService({
      applicationId: options.applicationId,
      realm: 'admin',
      sender: options.sender,
      target: new AdminPasswordResetRepository(options.db, options.applicationId),
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void> {
    return this.service.requestReset(input)
  }
}
```

```ts
// packages/admin/src/identity/service/admin-password-reset-confirm.service.ts
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import {
  PasswordResetConfirmService,
  type IdentityAuditEvent,
  type OtpVerifyService
} from '@comlino/console'
import { AdminPasswordResetRepository } from '../repository/admin-password-reset.repository.js'

export interface AdminPasswordResetConfirmServiceOptions {
  applicationId: string
  db: DatabaseService
  verifier: OtpVerifyService
  passwords: PasswordHasher
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

export class AdminPasswordResetConfirmService {
  private readonly service: PasswordResetConfirmService

  constructor(options: AdminPasswordResetConfirmServiceOptions) {
    this.service = new PasswordResetConfirmService({
      applicationId: options.applicationId,
      realm: 'admin',
      verifier: options.verifier,
      target: new AdminPasswordResetRepository(options.db, options.applicationId),
      passwords: options.passwords,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  resetPassword(input: { email?: string; phone?: string; code: string; newPassword: string }): Promise<void> {
    return this.service.resetPassword(input)
  }
}
```

- [ ] **Step 5: 更新 Admin schema、端点、聚合器、AdminUserService 与组件**

Admin `identity.schema.ts` 增加与 Portal 相同的 4 个 OTP schema；现有创建用户 schema 增加 `phone: { type: 'string', maxLength: 32 }`。

Admin 4 个端点文件与 Portal 对应端点结构相同，路由 id/路径相同（`identity.auth.contact.otp`、`identity.auth.contact.bind`、`identity.auth.password.forgot`、`identity.auth.password.reset`），分别调用 `AdminContactCodeService` / `AdminContactBindService` / `AdminPasswordResetRequestService` / `AdminPasswordResetConfirmService`。

`register-identity-endpoints.ts` options 增加：

```ts
    contactCode?: AdminContactCodeService
    contactBind?: AdminContactBindService
    passwordResetRequest?: AdminPasswordResetRequestService
    passwordResetConfirm?: AdminPasswordResetConfirmService
```

并在聚合器中注册这四个端点。

`AdminUserService.createUser`：`CreateAdminUserInput` 增加 `phone?: string`，传给 `identity.register` 的对象增加 `...(input.phone !== undefined ? { phone: input.phone } : {})`。

`packages/admin/src/component.ts`：
- 导入 4 个 Admin 服务与 `type IdentityAuditEvent, type OtpSendService, type OtpVerifyService`；
- `admin.endpoints` 的 `inject` 增加 `'security'`、`'identityOtpSender'`、`'identityOtpVerify'`；
- `apply` 中构造：

```ts
      const db = ctx.get('database') as DatabaseService
      const sender = ctx.get('identityOtpSender') as OtpSendService
      const verifier = ctx.get('identityOtpVerify') as OtpVerifyService
      const security = ctx.get('security') as SecurityService
      const audit = ctx.get('audit') as AuditService
      const verificationEnabled = config.config.security?.otp?.enabled === true
      const onAudit = async (event: IdentityAuditEvent): Promise<void> => {
        await audit.record({
          actorId: event.actorId ?? event.userId ?? 'anonymous',
          action: event.action,
          resource: 'identity.auth',
          ...(event.targetId !== undefined ? { targetId: event.targetId } : {}),
          scopeKey: 'system',
          code: event.code,
          success: event.success
        })
      }
      const contactCode = new AdminContactCodeService({ applicationId: options.applicationId, db, sender, onAudit })
      const contactBind = new AdminContactBindService({
        applicationId: options.applicationId, db, verifier, verificationEnabled, onAudit
      })
      const passwordResetRequest = new AdminPasswordResetRequestService({
        applicationId: options.applicationId, db, sender, onAudit
      })
      const passwordResetConfirm = new AdminPasswordResetConfirmService({
        applicationId: options.applicationId, db, verifier, passwords: security.passwords, onAudit
      })
      registerIdentityEndpoints(api, identity, {
        iam, adminUsers, cookie, contactCode, contactBind, passwordResetRequest, passwordResetConfirm
      })
```

- [ ] **Step 6: 运行测试确认通过**

Run: `pnpm vitest run packages/admin/test/identity-otp.test.ts packages/admin/test/password-change.test.ts packages/admin/test/admin-realm.test.ts`
Expected: PASS；既有测试若断言用户对象字段，更新为包含 `phone`、`contactBindingRequired`。

- [ ] **Step 7: 提交**

```bash
git add packages/admin/src/identity packages/admin/src/component.ts packages/admin/test/identity-otp.test.ts
git commit -m "feat(admin): add granular identity OTP services and endpoints"
```

---

### Task 14: 文档同步与全量验证

**Files:**
- Modify: `packages/console/README.md`、`packages/portal/README.md`、`packages/admin/README.md`、`packages/core/README.md`、`CHANGELOG.md`

- [ ] **Step 1: 更新文档**

- `packages/core/README.md`：`security.otp` 配置说明（默认值、开关只控制注册/绑定；密码重置始终需要验证码）。
- `packages/console/README.md`：OTP 服务组（`OtpSendService`/`OtpQueryService`/`OtpVerifyService` 各自职责与 `sendOtp/queryOtp/verifyOtp/consumeOtp/verifyAndConsumeOtp/revokeActive` 方法）、`identity.otp.send` 事件与外部监听示例（含渠道分支、不记录 code）、`IdentityRegistrationService` 与账号标识规则、`PasswordResetRequestService`/`PasswordResetConfirmService`、`ContactCodeService`/`ContactBindService` 模板与 Target 端口。
- `packages/portal/README.md`：6 个 Portal 小服务、新增端点（`/api/auth/register/otp`、扩展后的 `/api/auth/register`、`/api/auth/contact/otp`、`/api/auth/contact/bind`、`/api/auth/password/forgot`、`/api/auth/password/reset`）与 `ptl_*` 归属。
- `packages/admin/README.md`：4 个 Admin 小服务、4 个新增端点、`adm_*` 归属、不提供自助注册、`AdminUserService` 支持 `phone`。
- `CHANGELOG.md`：schemaVersion 5、`security.otp`、事件契约、新增端点与升级前清理重复邮箱/手机号注意事项。

- [ ] **Step 2: 全量验证**

Run:

```bash
pnpm typecheck
pnpm vitest run packages/base/test packages/core/test packages/console/test packages/portal/test packages/admin/test
pnpm schema:test
pnpm build
pnpm lint:arch
git diff --check
```

Expected: 全部 PASS；若全量 `pnpm test` 中其它测试因 `SafeUser` 新字段或组件注入变化失败，逐项修复断言/装配，不放宽安全语义。

- [ ] **Step 3: 提交**

```bash
git add packages/console/README.md packages/portal/README.md packages/admin/README.md packages/core/README.md CHANGELOG.md
git commit -m "docs: document identity OTP and password reset"
```

---

## 自检清单（执行者收尾前核对）

- [ ] 每个 service 只负责一个功能：OTP 发送/查询/校验分离；重置申请/确认分离；绑定发码/绑定确认分离；注册拆到 `IdentityRegistrationService`；realm 服务为小封装或注册策略。
- [ ] `IdentityService` 没有新增功能块，仅保留委托、登录标识解析与 mapper 调用；`identity-registration.service.ts` 单文件只做基础注册。
- [ ] 所有新增/修改文件未使用 `any` 或 `as never`，相对导入带 `.js`，文件 kebab-case，一个文件一个主导出。
- [ ] `cm_otp` 只存 `code_hash`，明文 code 只出现在 `identity.otp.send` 事件载荷里；日志/审计/错误不含 code。
- [ ] `verifyOtp` 失败计数在事务外持久化；重置/绑定/注册的 `consumeOtp` 在事务内条件更新，失败回滚业务写入。
- [ ] 跨 realm、跨 purpose、跨 channel 校验均在测试中覆盖。
- [ ] `pnpm typecheck`、`pnpm schema:test`、`pnpm build`、`pnpm lint:arch`、`git diff --check` 均已实际运行通过。
