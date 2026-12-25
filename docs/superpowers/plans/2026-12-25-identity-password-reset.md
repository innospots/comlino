# Identity OTP / 忘记密码实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 Comlino 中实现通用 OTP 能力（发送/查询/校验/消费）、可配置的注册与联系方式绑定校验，以及基于邮箱或手机号的忘记密码重置，并严格按 console 公共能力 / portal 与 admin realm 专属实现分层。

**Architecture:** `@comlino/base` 定义 `identity.otp.send` 事件契约；`@comlino/console` 提供 `OtpEntity`/`OtpRepository`/`OtpService`、通用模板 `PasswordResetService` 与 `ContactBindingService`（通过 Target 端口解耦 realm）、`IdentityService` 基础扩展和配置读取；`@comlino/portal` 与 `@comlino/admin` 各自提供仓储、专属服务、端点与组件装配。OTP 发送只通过现有进程内 `domainEvents` 发布事件，真实邮件/短信由外部扩展监听实现。

**Tech Stack:** TypeScript (ESM, NodeNext, `.js` 相对导入)、Cordis、MikroORM、Vitest、`@comlino/core` config/database/security/events、默认库三方言 schema 版本管理。

**Spec:** `docs/superpowers/specs/2026-12-25-identity-password-reset-design.md`

---

## 文件清单

新建：

- `packages/base/src/identity-events.ts`
- `packages/console/src/identity/domain/entity/otp.entity.ts`
- `packages/console/src/identity/repository/otp.repository.ts`
- `packages/console/src/identity/service/identity-service-context.ts`
- `packages/console/src/identity/service/otp.service.ts`
- `packages/console/src/identity/service/password-reset.service.ts`
- `packages/console/src/identity/service/contact-binding.service.ts`
- `packages/portal/src/identity/repository/portal-password-reset.repository.ts`
- `packages/portal/src/identity/repository/portal-contact-binding.repository.ts`
- `packages/portal/src/identity/repository/portal-registration.repository.ts`
- `packages/portal/src/identity/service/portal-password-reset.service.ts`
- `packages/portal/src/identity/service/portal-contact-binding.service.ts`
- `packages/portal/src/identity/service/portal-registration.service.ts`
- `packages/portal/src/identity/endpoint/request-registration-otp.endpoint.ts`
- `packages/portal/src/identity/endpoint/request-contact-otp.endpoint.ts`
- `packages/portal/src/identity/endpoint/bind-contact.endpoint.ts`
- `packages/portal/src/identity/endpoint/request-password-reset.endpoint.ts`
- `packages/portal/src/identity/endpoint/reset-password-by-code.endpoint.ts`
- `packages/admin/src/identity/repository/admin-password-reset.repository.ts`
- `packages/admin/src/identity/repository/admin-contact-binding.repository.ts`
- `packages/admin/src/identity/service/admin-password-reset.service.ts`
- `packages/admin/src/identity/service/admin-contact-binding.service.ts`
- `packages/admin/src/identity/endpoint/request-contact-otp.endpoint.ts`
- `packages/admin/src/identity/endpoint/bind-contact.endpoint.ts`
- `packages/admin/src/identity/endpoint/request-password-reset.endpoint.ts`
- `packages/admin/src/identity/endpoint/reset-password-by-code.endpoint.ts`
- `schemas/database/versions/2026-12-25_01-identity-otp/{manifest.json,sqlite/upgrade.sql,mysql/upgrade.sql,postgresql/upgrade.sql}`
- 测试：`packages/base/test/identity-events.test.ts`、`packages/console/test/otp-*.test.ts`、`packages/portal/test/identity-otp-*.test.ts`、`packages/admin/test/identity-otp.test.ts` 等

修改：

- `packages/base/src/index.ts`
- `packages/core/src/config/load.ts`、`packages/core/src/config/application.schema.ts`、`schemas/config/application.schema.json`、`packages/core/test/config.test.ts`
- `packages/console/src/identity/domain/entity/{user.entity.ts,portal-user.entity.ts,index.ts}`
- `packages/admin/src/identity/domain/entity/admin-user.entity.ts`
- `packages/console/src/identity/domain/constant/identity.constants.ts`
- `packages/console/src/shared/domain/constant/console.constants.ts`
- `packages/console/src/identity/service/identity.service.ts`
- `packages/console/src/identity/component.ts`、`packages/console/src/identity/index.ts`、`packages/console/src/preset.ts`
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
Expected: FAIL，提示找不到导出 `IDENTITY_OTP_SEND_EVENT`。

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

在 `packages/base/src/index.ts` 的 `export * from './identity.js'` 之后追加：

```ts
export * from './identity-events.js'
```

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
Expected: FAIL（schema 不允许 `otp` 字段）。

- [ ] **Step 3: 更新配置类型与两份 schema**

`packages/core/src/config/load.ts` 的 `ApplicationConfig['security']` 在 `masking: true` 之前加入：

```ts
    otp?: {
      enabled?: boolean
      ttlSeconds?: number
      resendIntervalSeconds?: number
      maxAttempts?: number
    }
```

`packages/core/src/config/application.schema.ts` 的 `properties.security.properties` 内加入（放在 `masking` 之前），并保持 `schemas/config/application.schema.json` 完全同步（把同一段 JSON 粘到对应位置）：

```json
        "otp": {
          "type": "object",
          "properties": {
            "enabled": {
              "type": "boolean"
            },
            "ttlSeconds": {
              "type": "integer",
              "minimum": 60,
              "maximum": 3600
            },
            "resendIntervalSeconds": {
              "type": "integer",
              "minimum": 0,
              "maximum": 600
            },
            "maxAttempts": {
              "type": "integer",
              "minimum": 1,
              "maximum": 20
            }
          },
          "additionalProperties": false
        },
```

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/core/test/config.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/config/load.ts packages/core/src/config/application.schema.ts schemas/config/application.schema.json packages/core/test/config.test.ts
git commit -m "feat(core): add security.otp configuration schema"
```

---

### Task 3: OTP 实体、用户手机号字段与唯一约束

**Files:**
- Create: `packages/console/src/identity/domain/entity/otp.entity.ts`
- Modify: `packages/console/src/identity/domain/entity/user.entity.ts`、`packages/console/src/identity/domain/entity/portal-user.entity.ts`、`packages/console/src/identity/domain/entity/index.ts`、`packages/admin/src/identity/domain/entity/admin-user.entity.ts`、`packages/console/src/preset.ts`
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
Expected: FAIL（找不到 `OtpEntity` / `cm_otp`）。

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

`packages/console/src/identity/domain/entity/user.entity.ts` 在 `emailNormalized` 字段后加入：

```ts
  @Property({ type: 'string', length: FIELD_LENGTH.small, nullable: true })
  phoneNormalized?: string
```

`packages/console/src/identity/domain/entity/portal-user.entity.ts` 与 `packages/admin/src/identity/domain/entity/admin-user.entity.ts` 在类上已有 `@Unique({ properties: ['applicationId', 'usernameNormalized'] })` 后各追加：

```ts
@Unique({ properties: ['applicationId', 'emailNormalized'] })
@Unique({ properties: ['applicationId', 'phoneNormalized'] })
```

`packages/console/src/identity/domain/entity/index.ts` 增加：

```ts
export * from './otp.entity.js'
```

`packages/console/src/preset.ts` 导入 `OtpEntity`（`import { OtpEntity } from './identity/domain/entity/otp.entity.js'`）并在 `consoleEntities()` 返回数组中 `identity.session` 之后加入 `OtpEntity`。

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
- Create: `schemas/database/versions/2026-12-25_01-identity-otp/manifest.json`、三方言 `upgrade.sql`
- Modify: `tests/database-schema.test.ts`、`schemas/database/README.md`
- Generated: `schemas/database/latest/**`、`schemas/database/versions/index.json`、`packages/cli/templates/database/**`

- [ ] **Step 1: 写迁移 SQL**

`schemas/database/versions/2026-12-25_01-identity-otp/sqlite/upgrade.sql`：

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

- [ ] **Step 2: 写 manifest（校验和用命令计算）**

Run:

```bash
cd schemas/database/versions/2026-12-25_01-identity-otp
shasum -a 256 sqlite/upgrade.sql mysql/upgrade.sql postgresql/upgrade.sql
```

创建 `manifest.json`，把命令输出的 `sha256` 值填入（`schemaVersion: 5`，`fromSchemaVersion: 4`，`toSchemaVersion: 5`，`breaking: false`）：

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
    "sqlite": "sha256:<sqlite 哈希>",
    "mysql": "sha256:<mysql 哈希>",
    "postgresql": "sha256:<postgresql 哈希>"
  }
}
```

- [ ] **Step 3: 生成 latest 与 CLI 模板**

Run: `pnpm build && pnpm schema:generate`
Expected: 输出 `schemaVersion 5`，`versions/index.json` 与 `latest/`、`packages/cli/templates/database/` 更新。检查 `latest/sqlite/ddl/001_console_schema.sql` 包含 `cm_otp`、`phone_normalized` 与四个新唯一索引；若生成的索引名与手写 upgrade SQL 不一致，以 generator 输出为准同步修改三个 `upgrade.sql` 并重新计算 checksums。

- [ ] **Step 4: 更新 schema 测试与 README**

`tests/database-schema.test.ts`：
- SQLite latest 测试：`expect(names).toHaveLength(27)` 改为 `28`；追加：

```ts
    expect(names).toContain('cm_otp')
    const otpColumns = (await connection.execute('pragma table_info(cm_otp)')) as Array<{ name: string }>
    expect(otpColumns.map((column) => column.name)).toEqual(
      expect.arrayContaining(['otp_id', 'realm', 'channel', 'target', 'code_hash', 'attempts', 'expires_at'])
    )
```

- 用户列断言循环中同时检查 `phone_normalized`：

```ts
    for (const table of ['adm_user', 'ptl_user']) {
      const userColumns = (await connection.execute(`pragma table_info(${table})`)) as Array<{ name: string }>
      expect(userColumns.map((column) => column.name), table).toContain('password_change_required')
      expect(userColumns.map((column) => column.name), table).toContain('phone_normalized')
    }
```

- MySQL/PostgreSQL 测试：`expect(tables).toHaveLength(26)` → `27`；`expect(indexes).toHaveLength(65)` → `72`；追加：

```ts
      expect(indexes).toContain('cm_otp_application_id_realm_purpose_channel_target_status_index')
      expect(indexes).toContain('cm_otp_code_hash_index')
      expect(indexes).toContain('adm_user_application_id_phone_normalized_unique')
      expect(indexes).toContain('ptl_user_application_id_email_normalized_unique')
```

`schemas/database/README.md`：表清单增加一行 `| OTP | cm_otp |`，把「26 张业务/框架表」改为 27；在版本说明与升级步骤中注明 `2026-12-25_01-identity-otp` 新增邮箱/手机号唯一约束，升级前需检查并清理重复的 `email_normalized` / `phone_normalized`：

```sql
select application_id, email_normalized, count(*) from adm_user where email_normalized is not null group by application_id, email_normalized having count(*) > 1;
select application_id, phone_normalized, count(*) from ptl_user where phone_normalized is not null group by application_id, phone_normalized having count(*) > 1;
```

- [ ] **Step 5: 运行 schema 测试**

Run: `pnpm schema:test`
Expected: PASS（版本 5、三方言校验和、latest/CLI 模板一致）。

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
import { parseContactIdentifier } from '../src/identity/domain/constant/identity.constants.js'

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
Expected: FAIL（新错误码与 helper 不存在）。

- [ ] **Step 3: 实现**

`packages/console/src/shared/domain/constant/console.constants.ts` 的 `ConsoleCodes` 增加：

```ts
  OTP_REQUIRED: { httpStatus: 400, messageKey: 'console.otpRequired' },
  OTP_INVALID: { httpStatus: 400, messageKey: 'console.otpInvalid' }
```

`CONSOLE_MESSAGES` zh-CN 增加：

```ts
    'console.otpRequired': '请先完成验证码校验',
    'console.otpInvalid': '验证码无效或已过期',
```

en-US 增加：

```ts
    'console.otpRequired': 'Verification code is required',
    'console.otpInvalid': 'The verification code is invalid or has expired',
```

`packages/console/src/identity/domain/constant/identity.constants.ts` 替换为：

```ts
import { CommonCodes, ValidationError, type IdentityOtpChannel } from '@comlino/base'

export const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const PHONE = /^\+?[0-9]{5,20}$/

/** Default lifetime for administrator-reset temporary passwords (7 days). */
export const TEMPORARY_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** Default OTP policy values; configuration overrides them at runtime. */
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
```

`packages/console/src/identity/index.ts` 增加导出：

```ts
export * from './domain/constant/identity.constants.js'
```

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
Expected: FAIL（`OtpRepository` 未实现）。

- [ ] **Step 4: 实现 service context 与仓储**

```ts
// packages/console/src/identity/service/identity-service-context.ts
import { randomUUID } from 'node:crypto'
import type { ExecutionContext, Principal } from '@comlino/base'

/** Trusted system execution context for identity service transactions. */
export function identityServiceContext(
  applicationId: string,
  realm: 'admin' | 'portal'
): ExecutionContext {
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
import type {
  IdentityOtpChannel,
  IdentityOtpPurpose,
  IdentityOtpRealm
} from '@comlino/base'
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
    const rows = await this.repository.find(
      {
        realm: filter.realm,
        purpose: filter.purpose,
        channel: filter.channel,
        target: filter.target,
        status: 'ACTIVE'
      },
      { orderBy: { createdAt: 'desc' }, limit: 1 }
    )
    return rows[0]
  }

  async revokeActiveByTarget(filter: OtpTargetFilter): Promise<number> {
    return this.repository.nativeUpdate(
      {
        realm: filter.realm,
        purpose: filter.purpose,
        channel: filter.channel,
        target: filter.target,
        status: 'ACTIVE'
      },
      { status: 'REVOKED' }
    )
  }

  async revokeActiveByUser(filter: {
    realm: IdentityOtpRealm
    purpose: IdentityOtpPurpose
    userId: string
  }): Promise<number> {
    return this.repository.nativeUpdate(
      {
        realm: filter.realm,
        purpose: filter.purpose,
        userId: filter.userId,
        status: 'ACTIVE'
      },
      { status: 'REVOKED' }
    )
  }

  async markConsumed(otpId: string, now: Date): Promise<boolean> {
    const affected = await this.repository.nativeUpdate(
      { otpId, status: 'ACTIVE' },
      { status: 'CONSUMED', consumedAt: now }
    )
    return affected > 0
  }

  async incrementAttempts(otpId: string): Promise<number> {
    const row = await this.repository.findOne({ otpId })
    if (!row) return 0
    const next = row.attempts + 1
    await this.repository.nativeUpdate({ otpId }, { attempts: next })
    return next
  }

  async markRevoked(otpId: string): Promise<void> {
    await this.repository.nativeUpdate({ otpId }, { status: 'REVOKED' })
  }
}
```

`packages/console/src/identity/index.ts` 增加：

```ts
export * from './repository/otp.repository.js'
```

说明：若 TypeScript 对 `FilterQuery<OtpEntity>` 与 `BoundaryRepository` 的 `where` 类型推导报错，显式给 `find`/`nativeUpdate` 的查询对象标注 `satisfies FilterQuery<OtpEntity>`，不要使用 `any` 或 `as never`。

- [ ] **Step 5: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/otp-repository.test.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/console/src/identity/repository packages/console/src/identity/service/identity-service-context.ts packages/console/src/identity/index.ts packages/console/test/otp-repository.test.ts packages/console/test/support/identity-test-app.ts
git commit -m "feat(console): add OTP repository and test harness"
```

---

### Task 7: 通用 `OtpService`

**Files:**
- Create: `packages/console/src/identity/service/otp.service.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/otp-service.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/otp-service.test.ts
import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { DomainEvent } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'
import { OtpRepository } from '../src/identity/repository/otp.repository.js'
import { OtpService } from '../src/identity/service/otp.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('OtpService', () => {
  it('sends email and sms codes, stores only digests, and publishes events', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const delivered: IdentityOtpSendPayload[] = []
      const dispose = events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const service = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', resendIntervalMs: 60_000, onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )

      const email = await service.sendOtp({
        purpose: 'register',
        channel: 'email',
        target: 'User@Example.com',
        correlationId: randomUUID()
      })
      expect(email.issued).toBe(true)
      expect(delivered).toHaveLength(1)
      expect(delivered[0]?.target).toBe('user@example.com')
      expect(delivered[0]?.code.length).toBeGreaterThan(32)

      const repo = new OtpRepository(db, 'identity-test-app')
      const stored = await repo.findActiveByTarget({
        realm: 'portal',
        purpose: 'register',
        channel: 'email',
        target: 'user@example.com'
      })
      expect(stored?.codeHash).not.toBe(delivered[0]?.code)

      const throttled = await service.sendOtp({
        purpose: 'register',
        channel: 'email',
        target: 'user@example.com'
      })
      expect(throttled).toEqual({ issued: false, reason: 'throttled' })

      const sms = await service.sendOtp({ purpose: 'password_reset', channel: 'sms', target: '138 0000 0000' })
      expect(sms.issued).toBe(true)
      expect(delivered[1]?.code).toMatch(/^\d{6}$/)

      const summary = await service.queryOtp({
        purpose: 'register',
        channel: 'email',
        target: 'user@example.com'
      })
      expect(summary?.otpId).toBe(delivered[0]?.otpId)
      expect(summary).not.toHaveProperty('codeHash')

      dispose()
    } finally {
      await app.stop()
    }
  })

  it('verifies codes, locks after max failed attempts, and consumes only once', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const service = new OtpService(
        { applicationId: 'identity-test-app', realm: 'portal', maxAttempts: 3, onDeliveryError: () => undefined },
        db,
        tokens,
        events
      )
      const sent = await service.sendOtp({
        purpose: 'bind_email',
        channel: 'email',
        target: 'bind@example.com',
        userId: 'usr_1'
      })
      expect(sent.issued).toBe(true)
      const code = delivered[0]!.code

      expect(
        await service.verifyOtp({ purpose: 'password_reset', channel: 'email', target: 'bind@example.com', code })
      ).toBeUndefined()
      expect(
        await service.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'other@example.com', code })
      ).toBeUndefined()
      expect(
        await service.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: 'wrong' })
      ).toBeUndefined()
      expect(
        await service.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: 'wrong' })
      ).toBeUndefined()
      expect(
        await service.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code: 'wrong' })
      ).toBeUndefined()
      expect(
        await service.verifyOtp({ purpose: 'bind_email', channel: 'email', target: 'bind@example.com', code })
      ).toBeUndefined()

      const sent2 = await service.sendOtp({
        purpose: 'bind_email',
        channel: 'email',
        target: 'bind@example.com',
        userId: 'usr_1'
      })
      expect(sent2.issued).toBe(true)
      const code2 = delivered[1]!.code
      const verified = await service.verifyOtp({
        purpose: 'bind_email',
        channel: 'email',
        target: 'bind@example.com',
        code: code2
      })
      expect(verified?.otpId).toBe(delivered[1]?.otpId)
      expect(await service.consumeOtp(verified!.otpId)).toBe(true)
      expect(await service.consumeOtp(verified!.otpId)).toBe(false)
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/otp-service.test.ts`
Expected: FAIL（`OtpService` 不存在）。

- [ ] **Step 3: 实现 `OtpService`**

```ts
// packages/console/src/identity/service/otp.service.ts
import { randomInt, randomUUID } from 'node:crypto'
import type { DomainEvent } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'
import type {
  IdentityOtpChannel,
  IdentityOtpPurpose,
  IdentityOtpRealm
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { TokenService } from '@comlino/core/security'
import { MAX_OTP_ATTEMPTS, OTP_RESEND_INTERVAL_MS, normalizeEmail, normalizePhone } from '../domain/constant/identity.constants.js'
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

export interface RevokeActiveInput {
  realm?: IdentityOtpRealm
  purpose: IdentityOtpPurpose
  channel?: IdentityOtpChannel
  target?: string
  userId?: string
}

export interface OtpServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  /** Defaults to 15 minutes. */
  ttlMs?: number
  /** Defaults to 60 seconds. */
  resendIntervalMs?: number
  /** Defaults to 5. */
  maxAttempts?: number
  onDeliveryError?: (error: unknown, info: { otpId?: string; purpose: IdentityOtpPurpose; channel: IdentityOtpChannel }) => void
}

function normalizeTarget(channel: IdentityOtpChannel, target: string): string {
  return channel === 'email' ? normalizeEmail(target) : normalizePhone(target)
}

function smsCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

/** Generic OTP send/query/verify/consume service; realm-neutral and event decoupled. */
export class OtpService {
  private readonly repository: OtpRepository

  constructor(
    private readonly options: OtpServiceOptions,
    private readonly db: DatabaseService,
    private readonly tokens: TokenService,
    private readonly events: EventBus
  ) {
    this.repository = new OtpRepository(db, options.applicationId)
  }

  private get ttlMs(): number {
    return this.options.ttlMs ?? 15 * 60 * 1000
  }

  private get resendIntervalMs(): number {
    return this.options.resendIntervalMs ?? OTP_RESEND_INTERVAL_MS
  }

  private get maxAttempts(): number {
    return this.options.maxAttempts ?? MAX_OTP_ATTEMPTS
  }

  async sendOtp(input: SendOtpInput): Promise<SendOtpResult> {
    const target = normalizeTarget(input.channel, input.target)
    const realm = this.options.realm
    const recent = await this.repository.findActiveByTarget({
      realm,
      purpose: input.purpose,
      channel: input.channel,
      target
    })
    if (recent && recent.createdAt.getTime() + this.resendIntervalMs > Date.now()) {
      return { issued: false, reason: 'throttled' }
    }

    const now = new Date()
    let code: string
    let codeHash: string
    let expiresAt: Date
    if (input.channel === 'email') {
      const pair = this.tokens.createToken(this.ttlMs, now)
      code = pair.token
      codeHash = pair.digest
      expiresAt = pair.expiresAt
    } else {
      code = smsCode()
      codeHash = this.tokens.digestToken(code)
      expiresAt = new Date(now.getTime() + this.ttlMs)
    }

    let created: { otpId: string; expiresAt: Date }
    try {
      created = await this.db.transaction(identityServiceContext(this.options.applicationId, realm), async () => {
        await this.repository.revokeActiveByTarget({
          realm,
          purpose: input.purpose,
          channel: input.channel,
          target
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
    } catch (error) {
      this.options.onDeliveryError?.(error, { purpose: input.purpose, channel: input.channel })
      throw error
    }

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
      this.options.onDeliveryError?.(error, {
        otpId: created.otpId,
        purpose: input.purpose,
        channel: input.channel
      })
    }
    return { issued: true, otpId: created.otpId, expiresAt: created.expiresAt }
  }

  async queryOtp(filter: OtpQuery): Promise<OtpSummary | undefined> {
    const row = await this.repository.findActiveByTarget({
      realm: filter.realm ?? this.options.realm,
      purpose: filter.purpose,
      channel: filter.channel,
      target: normalizeTarget(filter.channel, filter.target)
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

  async verifyOtp(input: VerifyOtpInput): Promise<VerifiedOtp | undefined> {
    const realm = input.realm ?? this.options.realm
    const target = normalizeTarget(input.channel, input.target)
    const row = await this.repository.findActiveByTarget({
      realm,
      purpose: input.purpose,
      channel: input.channel,
      target
    })
    if (!row) return undefined
    if (row.expiresAt.getTime() <= Date.now()) return undefined
    if (row.attempts >= this.maxAttempts) return undefined
    if (!this.tokens.verifyToken(input.code, row.codeHash)) {
      const attempts = await this.repository.incrementAttempts(row.otpId)
      if (attempts >= this.maxAttempts) await this.repository.markRevoked(row.otpId)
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
    return this.repository.revokeActiveByTarget({
      realm,
      purpose: input.purpose,
      channel: input.channel,
      target: normalizeTarget(input.channel, input.target)
    })
  }
}
```

`packages/console/src/identity/index.ts` 增加：

```ts
export * from './service/otp.service.js'
```

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/otp-service.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/service/otp.service.ts packages/console/src/identity/index.ts packages/console/test/otp-service.test.ts
git commit -m "feat(console): add generic OtpService"
```

---

### Task 8: 组件装配与 `IdentityService` 基础扩展

**Files:**
- Modify: `packages/console/src/identity/component.ts`、`packages/console/src/identity/service/identity.service.ts`、`packages/console/src/identity/index.ts`、`packages/console/src/index.ts`
- Test: `packages/console/test/identity-base.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/identity-base.test.ts
import { describe, expect, it } from 'vitest'
import type { IdentityService } from '../src/identity/service/identity.service.js'
import type { OtpService } from '../src/identity/service/otp.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('IdentityService base extensions', () => {
  it('supports email and phone account identifiers with login normalization', async () => {
    const { app } = await startIdentityTestApp({ otp: { enabled: true } })
    try {
      const identity = app.ctx.get('identity') as IdentityService
      expect(app.ctx.get('identityOtp')).toBeInstanceOf(Object as unknown as typeof OtpService)
      const byEmail = await identity.register({ email: 'Email.User@Example.com', password: 'correct horse battery' })
      expect(byEmail.username).toBe('email.user@example.com')
      expect(byEmail.contactBindingRequired).toBe(true)
      const byPhone = await identity.register({ phone: '138 0000 0001', password: 'correct horse battery' })
      expect(byPhone.username).toBe('13800000001')
      expect(byPhone.phone).toBe('13800000001')
      const login = await identity.login({ username: 'email.user@example.com', password: 'correct horse battery' })
      expect(login.user.id).toBe(byEmail.id)
      const phoneLogin = await identity.login({ username: '138 0000 0001', password: 'correct horse battery' })
      expect(phoneLogin.user.id).toBe(byPhone.id)
    } finally {
      await app.stop()
    }
  })

  it('rejects conflicting email/phone and validates identifier counts', async () => {
    const { app } = await startIdentityTestApp()
    try {
      const identity = app.ctx.get('identity') as IdentityService
      await identity.register({ username: 'alice', email: 'alice@example.com', password: 'correct horse battery' })
      await expect(
        identity.register({ username: 'bob', email: 'alice@example.com', password: 'correct horse battery' })
      ).rejects.toMatchObject({ status: { code: 'RESOURCE.CONFLICT' }, args: { field: 'email' } })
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

注意：`expect(app.ctx.get('identityOtp')).toBeInstanceOf(...)` 一行改成 `expect(app.ctx.get('identityOtp')).toBeDefined()`（`OtpService` 类型导入仅用于类型断言），避免运行时构造器断言问题。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/identity-base.test.ts`
Expected: FAIL（`identityOtp` 未提供、`register` 不接受邮箱/手机号账号标识）。

- [ ] **Step 3: 修改 `IdentityService`**

`packages/console/src/identity/service/identity.service.ts` 关键修改：

1. 顶部导入：

```ts
import {
  TEMPORARY_PASSWORD_TTL_MS,
  normalizeEmail as normalizeEmailInput,
  normalizePhone,
  normalizeUsername
} from '../domain/constant/identity.constants.js'
import type { IdentityOtpChannel } from '@comlino/base'
```

2. `IdentityAuditEvent` 的 `action` 联合类型扩展并增加 `channel`：

```ts
  action:
    | 'REGISTER'
    | 'LOGIN'
    | 'LOGIN_FAILED'
    | 'LOGOUT'
    | 'PASSWORD_CHANGED'
    | 'PASSWORD_RESET'
    | 'PASSWORD_RESET_REQUESTED'
    | 'PASSWORD_RESET_COMPLETED'
    | 'REGISTER_OTP_SENT'
    | 'CONTACT_OTP_SENT'
    | 'EMAIL_BOUND'
    | 'PHONE_BOUND'
    | 'USER_DISABLED'
    | 'SCOPE_SELECTED'
    | 'SCOPE_DENIED'
  success: boolean
  code: string
  userId?: string
  username?: string
  actorId?: string
  targetId?: string
  channel?: IdentityOtpChannel
  ip?: string
  userAgent?: string
```

3. `IdentityServiceOptions` 增加：

```ts
  /** Whether registration/binding requires OTP verification (from security.otp.enabled). */
  verificationEnabled?: boolean
```

4. `RegistrationInput` 改为：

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

5. `SafeUser` 增加：

```ts
  email?: string
  phone?: string
  contactBindingRequired: boolean
```

6. 删除私有 `normalizeUsername` / `normalizeEmail` 函数，改用导入的 helper（`normalizeEmailInput` 包装仍可保留为局部：

```ts
function normalizeEmail(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : normalizeEmailInput(value)
}
```

）。

7. 重写 `register` 为（完整替换现有方法）：

```ts
  async register(
    input: RegistrationInput,
    options: { passwordChangeRequired?: boolean } = {}
  ): Promise<SafeUser> {
    if (!input.password || input.password.length < 8) throw invalid('password', 'password must be at least 8 characters')
    const usernameInput = typeof input.username === 'string' ? input.username.trim() : ''
    const emailInput = typeof input.email === 'string' && input.email.trim() !== '' ? input.email : undefined
    const phoneInput = typeof input.phone === 'string' && input.phone.trim() !== '' ? input.phone : undefined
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
      usernameNormalized = emailInput !== undefined ? normalizeEmailInput(emailInput) : normalizePhone(phoneInput!)
      if (usernameNormalized.length > 128) throw invalid('email', 'email is too long')
    }
    const emailNormalized = emailInput !== undefined ? normalizeEmailInput(emailInput) : undefined
    const phoneNormalized = phoneInput !== undefined ? normalizePhone(phoneInput) : undefined
    const passwordHash = await this.options.passwords.hash(input.password)
    try {
      const created = await this.db.transaction(this.serviceContext(), async () => {
        const existingUsername = await this.users.findOne({ usernameNormalized })
        if (existingUsername) throw new ConflictError(undefined, { field: 'username' })
        if (emailNormalized !== undefined) {
          const existingEmail = await this.users.findOne({ emailNormalized })
          if (existingEmail) throw new ConflictError(undefined, { field: 'email' })
        }
        if (phoneNormalized !== undefined) {
          const existingPhone = await this.users.findOne({ phoneNormalized })
          if (existingPhone) throw new ConflictError(undefined, { field: 'phone' })
        }
        const user = await this.users.create({
          usernameNormalized,
          displayName: input.displayName?.trim() || usernameInput || emailNormalized || phoneNormalized || usernameNormalized,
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
        await this.audit({ action: 'REGISTER', success: true, code: 'OK', userId: user.userId, username: usernameNormalized })
        return this.toSafeUser(user)
      })
      await this.options.onUserReady?.(created)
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
```

8. 修改 `login` 中 userId 解析部分（从 `const usernameNormalized = ...` 到 `const credential = ...`）：将原来的按 `usernameNormalized` 直接查用户替换为：

```ts
    const loginId = normalizeUsername(input.username)
    let user = await this.users.findOne({ usernameNormalized: loginId })
    if (!user) {
      try {
        const phoneNormalized = normalizePhone(input.username)
        user = await this.users.findOne({ usernameNormalized: phoneNormalized })
      } catch {
        // not a phone-shaped identifier
      }
    }
    if (!user && EMAIL.test(loginId)) {
      user = await this.users.findOne({ emailNormalized: loginId })
    }
```

后续 credential 查询把 `identifier: usernameNormalized` 改为 `identifier: user.usernameNormalized`；审计事件中的 `username` 保持 `loginId`。注意其它引用 `usernameNormalized` 的代码（如 `LOGIN` audit）改为 `loginId`。

9. `toSafeUser` 返回对象补充：

```ts
      email: user.emailNormalized,
      phone: user.phoneNormalized,
      contactBindingRequired:
        this.options.verificationEnabled === true && (!user.emailNormalized || !user.phoneNormalized),
```

并在类型参数中补 `emailNormalized?: string; phoneNormalized?: string`（已有 emailNormalized；加 phoneNormalized）。

- [ ] **Step 4: 修改 `console/src/identity/component.ts` 与导出**

`component.ts` 修改：

- 导入：

```ts
import type { EventBus } from '@comlino/core/events'
import { OtpService } from './service/otp.service.js'
```

- `declare module 'cordis'` 增加：

```ts
    identityOtp: OtpService
```

- 组件定义 `provides: ['identity', 'identityOtp']`，`inject` 增加 `'domainEvents'`。
- `apply` 中构造 `OtpService` 并先 provide，再创建 `IdentityService` 并传入 `verificationEnabled`：

```ts
      const otpConfig = config.config.security?.otp
      const otp = new OtpService(
        {
          applicationId: options.applicationId,
          realm: options.realm,
          ...(otpConfig?.ttlSeconds !== undefined ? { ttlMs: otpConfig.ttlSeconds * 1000 } : {}),
          ...(otpConfig?.resendIntervalSeconds !== undefined
            ? { resendIntervalMs: otpConfig.resendIntervalSeconds * 1000 }
            : {}),
          ...(otpConfig?.maxAttempts !== undefined ? { maxAttempts: otpConfig.maxAttempts } : {}),
          onDeliveryError: (error) => {
            console.warn('[identity.otp.send] delivery failed', error)
          }
        },
        getDb(ctx),
        security.tokens,
        ctx.get('domainEvents') as EventBus
      )
      const disposeOtp = ctx.provide('identityOtp', otp)
      const identity = new IdentityService(
        {
          ...
          verificationEnabled: otpConfig?.enabled === true,
          ...
        },
        getDb(ctx)
      )
      const disposeIdentity = ctx.provide('identity', identity)
      return () => {
        disposeIdentity()
        disposeOtp()
      }
```

`packages/console/src/identity/index.ts` 导出补齐（确认包含）：

```ts
export * from './service/identity.service.js'
export * from './service/otp.service.js'
export * from './service/password-reset.service.js'
export * from './service/contact-binding.service.js'
export * from './service/identity-service-context.js'
export * from './repository/otp.repository.js'
export * from './domain/constant/identity.constants.js'
export * from './domain/entity/index.js'
```

`packages/console/src/index.ts` 追加（保证 realm 包可从 `@comlino/console` 根导入）：

```ts
export * from './identity/index.js'
```

若与已有 `export * from './identity/service/identity.service.js'` 等重复导出导致 TS 冲突，保留一份不重复的导出即可（`packages/console/src/index.ts` 中已有 `export * from './identity/service/identity.service.js'` 与 `export type { IdentityEntitySet, UserStatus } ...`，保留这些并补充其余 identity 导出）。

- [ ] **Step 5: 运行测试与回归**

Run: `pnpm vitest run packages/console/test/identity-base.test.ts packages/console/test/otp-service.test.ts packages/console/test/otp-repository.test.ts`
Expected: PASS。

Run: `pnpm vitest run packages/console/test packages/portal/test`
Expected: PASS；若已有测试断言 `SafeUser` 精确对象或注册校验错误，按新增字段 `phone`/`contactBindingRequired` 和校验规则更新断言（不要放宽行为）。

- [ ] **Step 6: 提交**

```bash
git add packages/console/src/identity packages/console/src/index.ts packages/console/test/identity-base.test.ts packages/console/test/support
git commit -m "feat(console): wire OtpService and extend identity base"
```

---

### Task 9: 通用 `PasswordResetService`

**Files:**
- Create: `packages/console/src/identity/service/password-reset.service.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/password-reset-service.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/password-reset-service.test.ts
import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
import type { SecurityService } from '@comlino/core/security'
import type { IdentityAuditEvent } from '../src/identity/service/identity.service.js'
import { OtpService } from '../src/identity/service/otp.service.js'
import { PasswordResetService, type PasswordResetTarget } from '../src/identity/service/password-reset.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

describe('PasswordResetService', () => {
  it('resets through email and phone codes, revokes sessions and audits without codes', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const security = app.ctx.get('security') as SecurityService
      const otp = new OtpService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens, events)
      const user = await app.ctx.get('identity').register({
        username: 'reset-user',
        email: 'reset@example.com',
        phone: '13800000002',
        password: 'old password 123'
      })
      let currentHash = (await security.passwords.hash('old password 123')).hash
      let resetCalls = 0
      const target: PasswordResetTarget = {
        findActiveUserByEmail: async (email) => (email === 'reset@example.com' ? { userId: user.id, email } : undefined),
        findActiveUserByPhone: async (phone) => (phone === '13800000002' ? { userId: user.id, phone } : undefined),
        findActiveUserById: async (userId) =>
          userId === user.id ? { userId, passwordHash: currentHash } : undefined,
        applyPasswordReset: async ({ passwordHash }) => {
          currentHash = passwordHash
          resetCalls += 1
        }
      }
      const audited: IdentityAuditEvent[] = []
      const service = new PasswordResetService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target,
        passwords: security.passwords,
        db,
        onAudit: (event) => {
          audited.push(event)
        }
      })
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })

      await service.requestReset({ email: 'reset@example.com', ip: '127.0.0.1' })
      expect(delivered).toHaveLength(1)
      expect(delivered[0]?.channel).toBe('email')
      expect(delivered[0]?.purpose).toBe('password_reset')
      await expect(
        service.resetPassword({ email: 'reset@example.com', code: 'bad-code', newPassword: 'new password 456' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })
      await service.resetPassword({
        email: 'reset@example.com',
        code: delivered[0]!.code,
        newPassword: 'new password 456'
      })
      expect(resetCalls).toBe(1)
      expect(await security.passwords.verify(currentHash, 'new password 456')).toBe(true)
      expect(audited.map((event) => event.action)).toEqual(['PASSWORD_RESET_REQUESTED', 'PASSWORD_RESET_COMPLETED'])
      expect(JSON.stringify(audited)).not.toContain(delivered[0]!.code)
      await expect(
        service.resetPassword({
          email: 'reset@example.com',
          code: delivered[0]!.code,
          newPassword: 'another password 789'
        })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })

      await service.requestReset({ phone: '13800000002' })
      expect(delivered).toHaveLength(2)
      expect(delivered[1]?.channel).toBe('sms')
      expect(delivered[1]?.code).toMatch(/^\d{6}$/)
      await service.resetPassword({
        phone: '13800000002',
        code: delivered[1]!.code,
        newPassword: 'new password 456'
      })
    } finally {
      await app.stop()
    }
  })

  it('stays silent for unknown identifiers and requires exactly one identifier', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const security = app.ctx.get('security') as SecurityService
      const otp = new OtpService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens, events)
      const service = new PasswordResetService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target: {
          findActiveUserByEmail: async () => undefined,
          findActiveUserByPhone: async () => undefined,
          findActiveUserById: async () => undefined,
          applyPasswordReset: async () => undefined
        },
        passwords: security.passwords,
        db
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

Run: `pnpm vitest run packages/console/test/password-reset-service.test.ts`
Expected: FAIL（`PasswordResetService` 不存在）。

- [ ] **Step 3: 实现 `PasswordResetService`**

```ts
// packages/console/src/identity/service/password-reset.service.ts
import {
  BusinessError,
  ValidationError,
  CommonCodes
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import { ConsoleCodes } from '../../shared/domain/constant/console.constants.js'
import { parseContactIdentifier } from '../domain/constant/identity.constants.js'
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpService } from './otp.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface PasswordResetTarget {
  findActiveUserByEmail(email: string): Promise<{ userId: string; email: string } | undefined>
  findActiveUserByPhone(phone: string): Promise<{ userId: string; phone: string } | undefined>
  findActiveUserById(userId: string): Promise<{ userId: string; passwordHash: string } | undefined>
  applyPasswordReset(input: { userId: string; passwordHash: string }): Promise<void>
}

export interface PasswordResetServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  otp: OtpService
  target: PasswordResetTarget
  passwords: PasswordHasher
  db: DatabaseService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Realm-neutral forgot-password flow; realm repositories implement PasswordResetTarget. */
export class PasswordResetService {
  constructor(private readonly options: PasswordResetServiceOptions) {}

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
    const sent = await this.options.otp.sendOtp({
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
    const verified = await this.options.otp.verifyOtp({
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
        if (!(await this.options.otp.consumeOtp(verified.otpId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        await this.options.target.applyPasswordReset({ userId: user.userId, passwordHash: hash.hash })
        await this.options.otp.revokeActive({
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

`packages/console/src/identity/index.ts` 增加：

```ts
export * from './service/password-reset.service.js'
```

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/password-reset-service.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/service/password-reset.service.ts packages/console/src/identity/index.ts packages/console/test/password-reset-service.test.ts
git commit -m "feat(console): add generic PasswordResetService"
```

---

### Task 10: 通用 `ContactBindingService`

**Files:**
- Create: `packages/console/src/identity/service/contact-binding.service.ts`
- Modify: `packages/console/src/identity/index.ts`
- Test: `packages/console/test/contact-binding-service.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/console/test/contact-binding-service.test.ts
import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
import type { Principal } from '@comlino/base'
import { OtpService } from '../src/identity/service/otp.service.js'
import { ContactBindingService, type ContactBindingTarget } from '../src/identity/service/contact-binding.service.js'
import { startIdentityTestApp } from './support/identity-test-app.js'

const principal: Principal = { id: 'usr_1', kind: 'user', realm: 'portal' }

describe('ContactBindingService', () => {
  it('requires a valid code when verification is enabled and updates the contact', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const otp = new OtpService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens, events)
      const user = { userId: 'usr_1', email: undefined as string | undefined, phone: undefined as string | undefined }
      let taken = false
      const target: ContactBindingTarget = {
        findActiveUserById: async (userId) => (userId === 'usr_1' ? { ...user } : undefined),
        isContactTaken: async () => taken,
        updateContact: async ({ channel, target: value }) => {
          if (channel === 'email') user.email = value
          else user.phone = value
        }
      }
      const service = new ContactBindingService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
        target,
        verificationEnabled: true,
        db
      })
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      await service.sendCode(principal, { email: 'bind@example.com' })
      expect(delivered[0]?.purpose).toBe('bind_email')
      await expect(service.bind(principal, { email: 'bind@example.com' })).rejects.toMatchObject({
        status: { code: 'CONSOLE.OTP_REQUIRED' }
      })
      await expect(
        service.bind(principal, { email: 'bind@example.com', code: 'wrong' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_INVALID' } })
      expect(await service.bind(principal, { email: 'bind@example.com', code: delivered[0]!.code })).toEqual({
        bound: true
      })
      expect(user.email).toBe('bind@example.com')
      taken = true
      await expect(service.sendCode(principal, { phone: '13800000003' })).rejects.toMatchObject({
        args: { field: 'phone' }
      })
    } finally {
      await app.stop()
    }
  })

  it('allows binding without code when verification is disabled', async () => {
    const { app, db, events, tokens } = await startIdentityTestApp()
    try {
      const otp = new OtpService({ applicationId: 'identity-test-app', realm: 'portal' }, db, tokens, events)
      const user = { userId: 'usr_1', phone: undefined as string | undefined }
      const service = new ContactBindingService({
        applicationId: 'identity-test-app',
        realm: 'portal',
        otp,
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
      expect(await service.bind(principal, { phone: '13800000004' })).toEqual({ bound: true })
      expect(user.phone).toBe('13800000004')
    } finally {
      await app.stop()
    }
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/console/test/contact-binding-service.test.ts`
Expected: FAIL（`ContactBindingService` 不存在）。

- [ ] **Step 3: 实现 `ContactBindingService`**

```ts
// packages/console/src/identity/service/contact-binding.service.ts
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
import type { IdentityAuditEvent } from './identity.service.js'
import type { OtpService, VerifiedOtp } from './otp.service.js'
import { identityServiceContext } from './identity-service-context.js'

export interface ContactBindingTarget {
  findActiveUserById(userId: string): Promise<{ userId: string; email?: string; phone?: string } | undefined>
  isContactTaken(input: { channel: IdentityOtpChannel; target: string; userId: string }): Promise<boolean>
  updateContact(input: { userId: string; channel: IdentityOtpChannel; target: string }): Promise<void>
}

export interface ContactBindingServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  otp: OtpService
  target: ContactBindingTarget
  verificationEnabled: boolean
  db: DatabaseService
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

function bindPurpose(channel: IdentityOtpChannel): 'bind_email' | 'bind_phone' {
  return channel === 'email' ? 'bind_email' : 'bind_phone'
}

/** Realm-neutral send-code / verify-and-bind flow for logged-in users. */
export class ContactBindingService {
  constructor(private readonly options: ContactBindingServiceOptions) {}

  async sendCode(
    principal: Principal,
    input: { email?: string; phone?: string }
  ): Promise<{ accepted: true }> {
    const { channel, target } = parseContactIdentifier(input)
    const user = await this.options.target.findActiveUserById(principal.id)
    if (!user) throw new NotFoundError()
    const field = channel === 'email' ? 'email' : 'phone'
    const current = channel === 'email' ? user.email : user.phone
    if (current === target) return { accepted: true }
    if (await this.options.target.isContactTaken({ channel, target, userId: principal.id })) {
      throw new ConflictError(undefined, { field })
    }
    const purpose = bindPurpose(channel)
    const sent = await this.options.otp.sendOtp({ purpose, channel, target, userId: principal.id })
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
      verified = await this.options.otp.verifyOtp({
        realm: this.options.realm,
        purpose,
        channel,
        target,
        code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    } else if (input.code) {
      verified = await this.options.otp.verifyOtp({
        realm: this.options.realm,
        purpose,
        channel,
        target,
        code: input.code
      })
      if (!verified) throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
    }

    await this.options.db.transaction(
      identityServiceContext(this.options.applicationId, this.options.realm),
      async () => {
        if (verified && !(await this.options.otp.consumeOtp(verified.otpId))) {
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

`packages/console/src/identity/index.ts` 增加：

```ts
export * from './service/contact-binding.service.js'
```

- [ ] **Step 4: 运行测试确认通过**

Run: `pnpm vitest run packages/console/test/contact-binding-service.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add packages/console/src/identity/service/contact-binding.service.ts packages/console/src/identity/index.ts packages/console/test/contact-binding-service.test.ts
git commit -m "feat(console): add generic ContactBindingService"
```

---

### Task 11: Portal 专属仓储与服务

**Files:**
- Create: `packages/portal/src/identity/repository/portal-password-reset.repository.ts`、`portal-contact-binding.repository.ts`、`portal-registration.repository.ts`
- Create: `packages/portal/src/identity/service/portal-password-reset.service.ts`、`portal-contact-binding.service.ts`、`portal-registration.service.ts`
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
import type { IdentityService } from '@comlino/console'
import type { OtpService } from '@comlino/console/identity'
import { PortalRegistrationService } from '../src/identity/service/portal-registration.service.js'
import { PortalContactBindingService } from '../src/identity/service/portal-contact-binding.service.js'
import { PortalPasswordResetService } from '../src/identity/service/portal-password-reset.service.js'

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
      authKeyRef: 'AUTH_KEY', masking: true,
      otp: { enabled: verificationEnabled }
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
    otp: app.ctx.get('identityOtp') as OtpService,
    passwords: security.passwords
  }
}

describe('Portal identity OTP services', () => {
  it('registers with email verification, binds contacts and resets password', async () => {
    const { app, db, events, identity, otp, passwords } = await startPortal(true)
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const registration = new PortalRegistrationService({
        applicationId: APP_ID, db, identity, otp, verificationEnabled: true
      })
      await registration.requestOtp({ email: 'new@example.com' })
      expect(delivered[0]?.purpose).toBe('register')
      const user = await registration.register({
        email: 'new@example.com',
        password: 'correct horse battery',
        code: delivered[0]!.code
      })
      expect(user.email).toBe('new@example.com')
      expect(user.contactBindingRequired).toBe(true)

      const binding = new PortalContactBindingService({ applicationId: APP_ID, db, otp, verificationEnabled: true })
      await binding.sendCode({ id: user.id, kind: 'user', realm: 'portal' }, { phone: '13800000010' })
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.purpose).toBe('bind_phone')
      await binding.bind(
        { id: user.id, kind: 'user', realm: 'portal' },
        { phone: '13800000010', code: bindEvent.code }
      )
      const profile = await identity.me({ id: user.id, kind: 'user', realm: 'portal' })
      expect(profile.phone).toBe('13800000010')
      expect(profile.contactBindingRequired).toBe(false)

      const reset = new PortalPasswordResetService({
        applicationId: APP_ID, db, otp, passwords
      })
      await reset.requestReset({ phone: '13800000010' })
      const resetEvent = delivered.at(-1)!
      expect(resetEvent.purpose).toBe('password_reset')
      await reset.resetPassword({ phone: '13800000010', code: resetEvent.code, newPassword: 'new password 456' })
      await expect(identity.login({ username: 'new@example.com', password: 'correct horse battery' })).rejects.toBeDefined()
      const login = await identity.login({ username: 'new@example.com', password: 'new password 456' })
      expect(login.user.id).toBe(user.id)
    } finally {
      await app.stop()
    }
  })

  it('requires exactly one identifier and rejects taken registration targets', async () => {
    const { app, db, identity, otp } = await startPortal(true)
    try {
      const registration = new PortalRegistrationService({ applicationId: APP_ID, db, identity, otp, verificationEnabled: true })
      await expect(registration.requestOtp({})).rejects.toMatchObject({ status: { code: 'COMMON.VALIDATION_FAILED' } })
      await identity.register({ email: 'taken@example.com', password: 'correct horse battery' })
      await expect(registration.requestOtp({ email: 'taken@example.com' })).rejects.toMatchObject({
        args: { field: 'email' }
      })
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
Expected: FAIL（Portal 服务不存在）。

- [ ] **Step 3: 实现 Portal 仓储**

```ts
// packages/portal/src/identity/repository/portal-password-reset.repository.ts
import { NotFoundError } from '@comlino/base'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import { PortalUserEntity, type PasswordResetTarget } from '@comlino/console'
import { PortalCredentialEntity } from '../domain/entity/portal-credential.entity.js'
import { PortalSessionEntity } from '../domain/entity/portal-session.entity.js'

/** Portal realm implementation of the generic password reset target. */
export class PortalPasswordResetRepository implements PasswordResetTarget {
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

实现要求：`BoundaryRepository` 的 `where` 若触发类型推导问题，用 `FilterQuery<Entity>` 标注查询对象，不使用 `any` / `as never`。

```ts
// packages/portal/src/identity/repository/portal-contact-binding.repository.ts
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { IdentityOtpChannel } from '@comlino/base'
import { PortalUserEntity, type ContactBindingTarget } from '@comlino/console'

/** Portal realm contact-binding target backed by ptl_user. */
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
    const byContact = await this.users.findOne(contact)
    if (byContact) return true
    return (await this.users.findOne({ usernameNormalized: input.target })) !== null
  }
}
```

- [ ] **Step 4: 实现 Portal 服务**

```ts
// packages/portal/src/identity/service/portal-password-reset.service.ts
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import {
  PasswordResetService,
  type IdentityAuditEvent,
  type OtpService
} from '@comlino/console'
import { PortalPasswordResetRepository } from '../repository/portal-password-reset.repository.js'

export interface PortalPasswordResetServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  passwords: PasswordHasher
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal-specific forgot-password service; delegates shared flow to console. */
export class PortalPasswordResetService {
  private readonly service: PasswordResetService

  constructor(options: PortalPasswordResetServiceOptions) {
    this.service = new PasswordResetService({
      applicationId: options.applicationId,
      realm: 'portal',
      otp: options.otp,
      target: new PortalPasswordResetRepository(options.db, options.applicationId),
      passwords: options.passwords,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void> {
    return this.service.requestReset(input)
  }

  resetPassword(input: { email?: string; phone?: string; code: string; newPassword: string }): Promise<void> {
    return this.service.resetPassword(input)
  }
}
```

```ts
// packages/portal/src/identity/service/portal-contact-binding.service.ts
import type { Principal } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import {
  ContactBindingService,
  type IdentityAuditEvent,
  type OtpService
} from '@comlino/console'
import { PortalContactBindingRepository } from '../repository/portal-contact-binding.repository.js'

export interface PortalContactBindingServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal-specific contact binding service using ptl_user. */
export class PortalContactBindingService {
  private readonly service: ContactBindingService

  constructor(options: PortalContactBindingServiceOptions) {
    this.service = new ContactBindingService({
      applicationId: options.applicationId,
      realm: 'portal',
      otp: options.otp,
      target: new PortalContactBindingRepository(options.db, options.applicationId),
      verificationEnabled: options.verificationEnabled,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  sendCode(principal: Principal, input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    return this.service.sendCode(principal, input)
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
// packages/portal/src/identity/service/portal-registration.service.ts
import { BusinessError, CommonCodes, ConflictError, ValidationError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import {
  ConsoleCodes,
  type IdentityAuditEvent,
  type IdentityService,
  type OtpService,
  type RegistrationInput,
  identityServiceContext,
  parseContactIdentifier
} from '@comlino/console'
import { PortalRegistrationRepository } from '../repository/portal-registration.repository.js'

export interface PortalRegistrationServiceOptions {
  applicationId: string
  db: DatabaseService
  identity: IdentityService
  otp: OtpService
  verificationEnabled: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

/** Portal self-registration policy: OTP required for email/phone when enabled. */
export class PortalRegistrationService {
  private readonly repository: PortalRegistrationRepository

  constructor(private readonly options: PortalRegistrationServiceOptions) {
    this.repository = new PortalRegistrationRepository(options.db, options.applicationId)
  }

  async requestOtp(input: { email?: string; phone?: string }): Promise<{ accepted: true }> {
    const { channel, target } = parseContactIdentifier(input)
    if (await this.repository.isIdentifierTaken({ channel, target })) {
      throw new ConflictError(undefined, { field: channel === 'email' ? 'email' : 'phone' })
    }
    const sent = await this.options.otp.sendOtp({ purpose: 'register', channel, target })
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
      const verified = await this.options.otp.verifyOtp({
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
        if (!(await this.options.otp.consumeOtp(verifiedId))) {
          throw new BusinessError(ConsoleCodes.OTP_INVALID, { field: 'code' })
        }
        return this.options.identity.register(input)
      }
    )
  }
}
```

**补充到 Task 8 的导出要求**：`packages/console/src/index.ts` 必须能导出 `OtpEntity`、`OtpRepository`、`OtpService`、`PasswordResetService`、`PasswordResetTarget`、`ContactBindingService`、`ContactBindingTarget`、`identityServiceContext`、`normalizeEmail`、`normalizePhone`、`normalizeUsername`、`parseContactIdentifier`、`IdentityAuditEvent`、`IdentityService`、`RegistrationInput` 与 `ConsoleCodes`（从 `@comlino/console` 根导入）。

- [ ] **Step 5: 运行测试确认通过**

Run: `pnpm vitest run packages/portal/test/identity-otp-services.test.ts`
Expected: PASS。

- [ ] **Step 6: 提交**

```bash
git add packages/portal/src/identity/repository packages/portal/src/identity/service packages/portal/test/identity-otp-services.test.ts
git commit -m "feat(portal): add identity OTP realm services"
```

---

### Task 12: Portal 端点、schema 与组件装配

**Files:**
- Modify: `packages/portal/src/identity/domain/request/identity.schema.ts`、`packages/portal/src/identity/endpoint/create-registration.endpoint.ts`、`packages/portal/src/identity/endpoint/register-identity-endpoints.ts`、`packages/portal/src/component.ts`
- Create: 5 个 endpoint 文件
- Test: `packages/portal/test/identity-otp-http.test.ts`

- [ ] **Step 0: 准备 Portal 测试 helper**

Run:

```bash
mkdir -p packages/portal/test/support
cp packages/console/test/support/identity-test-app.ts packages/portal/test/support/identity-test-app.ts
```

随后把 `packages/portal/test/identity-otp-http.test.ts` 的 helper 导入写成 `from './support/identity-test-app.js'`（helper 内已从 `@comlino/portal` 导入 `createPortalComponents`/`portalContributionSource`/`portalRealmEntities`，与应用 id `identity-test-app` 保持一致）。

- [ ] **Step 1: 写失败 HTTP 测试**

```ts
// packages/portal/test/identity-otp-http.test.ts
import { describe, expect, it } from 'vitest'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
import type { EventBus } from '@comlino/core/events'
import { startIdentityTestApp } from './support/identity-test-app.js'

// 复用 Task 6 的 helper，只把配置改成带上 otp
describe('portal identity OTP endpoints', () => {
  it('registers, binds and resets through public/authenticated HTTP endpoints', async () => {
    const { app, server, events } = await startIdentityTestApp({ otp: { enabled: true } })
    try {
      const delivered: IdentityOtpSendPayload[] = []
      const bus = events as EventBus
      bus.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })

      const otp = await server.inject({ method: 'POST', url: '/api/auth/register/otp', payload: { email: 'http@example.com' } })
      expect(otp.statusCode).toBe(200)
      expect(otp.json().data).toEqual({ accepted: true })
      expect(delivered[0]?.purpose).toBe('register')

      const missing = await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { email: 'http@example.com', password: 'correct horse battery' }
      })
      expect(missing.statusCode).toBe(400)
      expect(missing.json().code).toBe('CONSOLE.OTP_REQUIRED')

      const registered = await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { email: 'http@example.com', password: 'correct horse battery', code: delivered[0]!.code }
      })
      expect(registered.statusCode).toBe(201)
      const userId = registered.json().data.id as string
      expect(registered.json().data.contactBindingRequired).toBe(true)

      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'http@example.com', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string

      const anonymous = await server.inject({ method: 'POST', url: '/api/auth/contact/otp', payload: { phone: '13800000020' } })
      expect(anonymous.statusCode).toBe(401)

      const bindOtp = await server.inject({
        method: 'POST',
        url: '/api/auth/contact/otp',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '138 0000 0020' }
      })
      expect(bindOtp.statusCode).toBe(200)
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.purpose).toBe('bind_phone')
      const bound = await server.inject({
        method: 'POST',
        url: '/api/auth/contact/bind',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '138 0000 0020', code: bindEvent.code }
      })
      expect(bound.statusCode).toBe(200)
      expect(bound.json().data).toEqual({ bound: true })

      const forgotUnknown = await server.inject({
        method: 'POST',
        url: '/api/auth/password/forgot',
        payload: { email: 'nobody@example.com' }
      })
      expect(forgotUnknown.statusCode).toBe(200)
      const forgot = await server.inject({
        method: 'POST',
        url: '/api/auth/password/forgot',
        payload: { phone: '13800000020' }
      })
      expect(forgot.statusCode).toBe(200)
      const resetEvent = delivered.at(-1)!
      expect(resetEvent.purpose).toBe('password_reset')
      expect(resetEvent.channel).toBe('sms')
      const reset = await server.inject({
        method: 'POST',
        url: '/api/auth/password/reset',
        payload: { phone: '13800000020', code: resetEvent.code, newPassword: 'new password 456' }
      })
      expect(reset.statusCode).toBe(200)
      expect(reset.json().data).toEqual({ reset: true })

      const oldSession = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(oldSession.statusCode).toBe(401)
      const newLogin = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'http@example.com', password: 'new password 456' }
      })
      expect(newLogin.statusCode).toBe(200)
      expect(userId).toBeTruthy()
    } finally {
      await app.stop()
    }
  })
})
```

说明：`startIdentityTestApp` 需支持 `otp` 选项（Task 6 已支持）；测试 helper 使用 `consoleEntities('portal', portalRealmEntities)` 与 `createPortalComponents({ applicationId: 'identity-test-app' })`，不要跨包导入 `packages/console/test` 下的文件。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/portal/test/identity-otp-http.test.ts`
Expected: FAIL（端点 404）。

- [ ] **Step 3: 更新 schema**

`packages/portal/src/identity/domain/request/identity.schema.ts` 修改 `REGISTER_SCHEMA` 并新增：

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

- [ ] **Step 4: 实现端点**

```ts
// packages/portal/src/identity/endpoint/request-registration-otp.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalRegistrationService } from '../service/portal-registration.service.js'
import { CONTACT_OTP_SCHEMA } from '../domain/request/identity.schema.js'

export function registerRequestRegistrationOtpEndpoint(
  api: ApiRegistry,
  registration: PortalRegistrationService
): void {
  api.register({
    id: 'identity.auth.register.otp',
    method: 'POST',
    path: '/api/auth/register/otp',
    summary: 'Send registration verification code',
    tags: ['identity/auth'],
    access: { type: 'public' },
    schema: { body: CONTACT_OTP_SCHEMA },
    handler: async (request) =>
      registration.requestOtp(request.body as { email?: string; phone?: string })
  })
}
```

```ts
// packages/portal/src/identity/endpoint/request-contact-otp.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalContactBindingService } from '../service/portal-contact-binding.service.js'
import { CONTACT_OTP_SCHEMA } from '../domain/request/identity.schema.js'

export function registerRequestContactOtpEndpoint(
  api: ApiRegistry,
  contactBinding: PortalContactBindingService
): void {
  api.register({
    id: 'identity.auth.contact.otp',
    method: 'POST',
    path: '/api/auth/contact/otp',
    summary: 'Send contact binding verification code',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    schema: { body: CONTACT_OTP_SCHEMA },
    handler: async (request) =>
      contactBinding.sendCode(
        request.context.principal,
        request.body as { email?: string; phone?: string }
      )
  })
}
```

```ts
// packages/portal/src/identity/endpoint/bind-contact.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalContactBindingService } from '../service/portal-contact-binding.service.js'
import { CONTACT_BIND_SCHEMA } from '../domain/request/identity.schema.js'

export function registerBindContactEndpoint(
  api: ApiRegistry,
  contactBinding: PortalContactBindingService
): void {
  api.register({
    id: 'identity.auth.contact.bind',
    method: 'POST',
    path: '/api/auth/contact/bind',
    summary: 'Verify and bind email or phone',
    tags: ['identity/auth'],
    access: { type: 'authenticated' },
    schema: { body: CONTACT_BIND_SCHEMA },
    handler: async (request) =>
      contactBinding.bind(
        request.context.principal,
        request.body as { email?: string; phone?: string; code?: string }
      )
  })
}
```

```ts
// packages/portal/src/identity/endpoint/request-password-reset.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalPasswordResetService } from '../service/portal-password-reset.service.js'
import { PASSWORD_FORGOT_SCHEMA } from '../domain/request/identity.schema.js'

export function registerRequestPasswordResetEndpoint(
  api: ApiRegistry,
  passwordReset: PortalPasswordResetService
): void {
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
      await passwordReset.requestReset({
        ...body,
        ip: request.context.ip,
        userAgent: request.context.userAgent
      })
      return { accepted: true }
    }
  })
}
```

```ts
// packages/portal/src/identity/endpoint/reset-password-by-code.endpoint.ts
import type { ApiRegistry } from '@comlino/service'
import type { PortalPasswordResetService } from '../service/portal-password-reset.service.js'
import { PASSWORD_RESET_SCHEMA } from '../domain/request/identity.schema.js'

export function registerResetPasswordByCodeEndpoint(
  api: ApiRegistry,
  passwordReset: PortalPasswordResetService
): void {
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
      await passwordReset.resetPassword(body)
      return { reset: true }
    }
  })
}
```

`create-registration.endpoint.ts` 改为接收 `registration: PortalRegistrationService`，handler 调用 `registration.register(request.body as RegistrationInput & { code?: string })`。

`register-identity-endpoints.ts`：options 增加 `passwordReset?: PortalPasswordResetService`、`contactBinding?: PortalContactBindingService`、`registration?: PortalRegistrationService`；用 `const passwordReset = options.passwordReset as PortalPasswordResetService` 等（沿用现有 `options.iam as IamService` 风格），注册新增端点并替换 `registerCreateRegistrationEndpoint(api, registration)`。

- [ ] **Step 5: 装配 Portal 组件**

`packages/portal/src/component.ts`：
- imports：`OtpService`, `PasswordResetService` 不需要；需要 `PortalPasswordResetService`, `PortalContactBindingService`, `PortalRegistrationService`, `type IdentityAuditEvent`, `type OtpService`；`AuditService`, `SecurityService` 已从 @comlino/console/security 导入。
- `portal.endpoints` 的 `inject` 增加 `'identityOtp'`。
- `apply(ctx)` 中在 `registerIdentityEndpoints` 前构造：

```ts
      const db = ctx.get('database') as DatabaseService
      const identity = ctx.get('identity') as IdentityService
      const otp = ctx.get('identityOtp') as OtpService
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
      const passwordReset = new PortalPasswordResetService({
        applicationId: options.applicationId,
        db,
        otp,
        passwords: security.passwords,
        onAudit
      })
      const contactBinding = new PortalContactBindingService({
        applicationId: options.applicationId,
        db,
        otp,
        verificationEnabled,
        onAudit
      })
      const registration = new PortalRegistrationService({
        applicationId: options.applicationId,
        db,
        identity,
        otp,
        verificationEnabled,
        onAudit
      })
```

并把 `registerIdentityEndpoints(api, identity, { ..., passwordReset, contactBinding, registration })` 传入。

- [ ] **Step 6: 运行测试确认通过**

Run: `pnpm vitest run packages/portal/test/identity-otp-http.test.ts packages/portal/test/identity-otp-services.test.ts`
Expected: PASS。

- [ ] **Step 7: 提交**

```bash
git add packages/portal/src/identity packages/portal/src/component.ts packages/portal/test/identity-otp-http.test.ts
git commit -m "feat(portal): add identity OTP HTTP endpoints"
```

---

### Task 13: Admin 专属仓储、服务、端点与装配

**Files:**
- Create: `packages/admin/src/identity/repository/admin-password-reset.repository.ts`、`admin-contact-binding.repository.ts`
- Create: `packages/admin/src/identity/service/admin-password-reset.service.ts`、`admin-contact-binding.service.ts`
- Create: `packages/admin/src/identity/endpoint/request-contact-otp.endpoint.ts`、`bind-contact.endpoint.ts`、`request-password-reset.endpoint.ts`、`reset-password-by-code.endpoint.ts`
- Modify: `packages/admin/src/identity/service/admin-user.service.ts`、`packages/admin/src/identity/domain/request/identity.schema.ts`、`packages/admin/src/identity/endpoint/register-identity-endpoints.ts`、`packages/admin/src/component.ts`
- Test: `packages/admin/test/identity-otp.test.ts`

- [ ] **Step 1: 写失败测试**

```ts
// packages/admin/test/identity-otp.test.ts
import { describe, expect, it } from 'vitest'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { SecurityService } from '@comlino/core/security'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities, type IdentityService } from '@comlino/console'
import type { OtpService } from '@comlino/console/identity'
import { adminContributionSource, adminRealmEntities, createAdminComponents } from '@comlino/admin'
import { IDENTITY_OTP_SEND_EVENT, type DomainEvent, type IdentityOtpSendPayload } from '@comlino/base'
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
      authKeyRef: 'AUTH_KEY', masking: true,
      otp: { enabled: otpEnabled }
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
  const security = app.ctx.get('security') as SecurityService
  return {
    app,
    server: app.ctx.get('http') as HttpServer,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    identity: app.ctx.get('identity') as IdentityService,
    otp: app.ctx.get('identityOtp') as OtpService,
    passwords: security.passwords
  }
}

describe('Admin identity OTP', () => {
  it('supports contact binding and password reset against adm tables only', async () => {
    const { app, server, events, identity, otp, passwords, db } = await startAdmin(true)
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<DomainEvent<IdentityOtpSendPayload>>(IDENTITY_OTP_SEND_EVENT, (event) => delivered.push(event.payload))
      const admin = await identity.register({
        username: 'admin-user', email: 'admin@example.com', password: 'correct horse battery'
      })
      const login = await server.inject({
        method: 'POST', url: '/api/auth/login',
        payload: { username: 'admin-user', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string

      const otpRes = await server.inject({
        method: 'POST', url: '/api/auth/contact/otp',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '13800000030' }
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
        method: 'POST', url: '/api/auth/password/forgot',
        payload: { phone: '13800000030' }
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
      expect(db).toBeDefined()
      expect(otp).toBeDefined()
      expect(passwords).toBeDefined()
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
        username: 'created-admin',
        password: 'correct horse battery',
        phone: '13800000031'
      })
      expect(created.phone).toBe('13800000031')
      await expect(
        service.createUser(actor, {
          username: 'created-admin-2',
          password: 'correct horse battery',
          phone: '13800000031'
        })
      ).rejects.toMatchObject({ args: { field: 'phone' } })
    } finally {
      await app.stop()
    }
  })
})
```

实现注意：在测试顶部补充 `import type { RequestContext } from '@comlino/base'` 与 `import type { IamService } from '@comlino/console'`；不要使用 `any` / `as never`。

- [ ] **Step 2: 运行测试确认失败**

Run: `pnpm vitest run packages/admin/test/identity-otp.test.ts`
Expected: FAIL（admin OTP 端点/服务不存在）。

- [ ] **Step 3: 实现 Admin 仓储与服务**

`admin-password-reset.repository.ts` 与 Portal 版本结构相同，换成 `AdminUserEntity` / `AdminCredentialEntity` / `AdminSessionEntity`（从 `../domain/entity/...` 导入，全部基于 `adm_*`）：

```ts
// packages/admin/src/identity/repository/admin-password-reset.repository.ts
import { NotFoundError } from '@comlino/base'
import type { BoundaryRepository, DatabaseService } from '@comlino/core/database'
import type { PasswordResetTarget } from '@comlino/console'
import { AdminCredentialEntity } from '../domain/entity/admin-credential.entity.js'
import { AdminSessionEntity } from '../domain/entity/admin-session.entity.js'
import { AdminUserEntity } from '../domain/entity/admin-user.entity.js'

export class AdminPasswordResetRepository implements PasswordResetTarget {
  private readonly users: BoundaryRepository<AdminUserEntity>
  private readonly credentials: BoundaryRepository<AdminCredentialEntity>
  private readonly sessions: BoundaryRepository<AdminSessionEntity>

  constructor(db: DatabaseService, applicationId: string) {
    this.users = db.boundaryRepository(AdminUserEntity, { applicationId })
    this.credentials = db.boundaryRepository(AdminCredentialEntity, { applicationId })
    this.sessions = db.boundaryRepository(AdminSessionEntity, {})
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

`admin-contact-binding.repository.ts` 与 Portal 版本相同，换成 `AdminUserEntity`（`adm_user`）。

`admin-password-reset.service.ts`：

```ts
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import {
  PasswordResetService,
  type IdentityAuditEvent,
  type OtpService
} from '@comlino/console'
import { AdminPasswordResetRepository } from '../repository/admin-password-reset.repository.js'

export interface AdminPasswordResetServiceOptions {
  applicationId: string
  db: DatabaseService
  otp: OtpService
  passwords: PasswordHasher
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
}

export class AdminPasswordResetService {
  private readonly service: PasswordResetService

  constructor(options: AdminPasswordResetServiceOptions) {
    this.service = new PasswordResetService({
      applicationId: options.applicationId,
      realm: 'admin',
      otp: options.otp,
      target: new AdminPasswordResetRepository(options.db, options.applicationId),
      passwords: options.passwords,
      db: options.db,
      ...(options.onAudit !== undefined ? { onAudit: options.onAudit } : {})
    })
  }

  requestReset(input: { email?: string; phone?: string; ip?: string; userAgent?: string }): Promise<void> {
    return this.service.requestReset(input)
  }

  resetPassword(input: { email?: string; phone?: string; code: string; newPassword: string }): Promise<void> {
    return this.service.resetPassword(input)
  }
}
```

`admin-contact-binding.service.ts` 与 Portal 版本相同，realm 改为 `'admin'`，repository 换成 `AdminContactBindingRepository`。

- [ ] **Step 4: 更新 Admin schema、端点与聚合器**

Admin 的 `identity.schema.ts` 增加 `CONTACT_OTP_SCHEMA`、`CONTACT_BIND_SCHEMA`、`PASSWORD_FORGOT_SCHEMA`、`PASSWORD_RESET_SCHEMA`（内容与 Portal 相同）；`CREATE_USER_SCHEMA`（或现有创建用户 schema）增加 `phone: { type: 'string', maxLength: 32 }`。

四个 Admin 端点文件与 Portal 对应文件相同，只是路由类型改为 Admin 服务类；`register-identity-endpoints.ts` 的 options 增加：

```ts
    /** Portal-style OTP password reset service for the admin realm. */
    passwordReset?: AdminPasswordResetService
    /** Portal-style contact binding service for the admin realm. */
    contactBinding?: AdminContactBindingService
```

在聚合器中注册：

```ts
  registerRequestContactOtpEndpoint(api, options.contactBinding as AdminContactBindingService)
  registerBindContactEndpoint(api, options.contactBinding as AdminContactBindingService)
  registerRequestPasswordResetEndpoint(api, options.passwordReset as AdminPasswordResetService)
  registerResetPasswordByCodeEndpoint(api, options.passwordReset as AdminPasswordResetService)
```

路由 id/路径与 Portal 相同（`identity.auth.contact.otp`、`identity.auth.contact.bind`、`identity.auth.password.forgot`、`identity.auth.password.reset`），但 Admin 进程与 Portal 隔离。

`AdminUserService`：

```ts
export interface CreateAdminUserInput {
  username: string
  password: string
  displayName?: string
  email?: string
  phone?: string
  roleIds?: ReadonlyArray<string>
}
```

`createUser` 里传给 `identity.register` 的对象增加 `...(input.phone !== undefined ? { phone: input.phone } : {})`。

- [ ] **Step 5: 装配 Admin 组件**

`packages/admin/src/component.ts`：
- imports 增加 `type OtpService`, `type IdentityAuditEvent`, `AdminPasswordResetService`, `AdminContactBindingService`, `type SecurityService`；
- `admin.endpoints` 的 `inject` 增加 `'security'`、`'identityOtp'`；
- `apply` 中构造：

```ts
      const otp = ctx.get('identityOtp') as OtpService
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
      const passwordReset = new AdminPasswordResetService({
        applicationId: options.applicationId,
        db: ctx.get('database') as DatabaseService,
        otp,
        passwords: security.passwords,
        onAudit
      })
      const contactBinding = new AdminContactBindingService({
        applicationId: options.applicationId,
        db: ctx.get('database') as DatabaseService,
        otp,
        verificationEnabled,
        onAudit
      })
```

并把 `{ iam, adminUsers, cookie, passwordReset, contactBinding }` 传入 `registerIdentityEndpoints`。Admin `createAdminComponents` 的 `options` 类型需要含 `applicationId`（已有）。

- [ ] **Step 6: 运行测试确认通过**

Run: `pnpm vitest run packages/admin/test/identity-otp.test.ts packages/admin/test/password-change.test.ts packages/admin/test/admin-realm.test.ts`
Expected: PASS；若既有 Admin 测试断言用户对象字段，更新为包含 `phone`、`contactBindingRequired` 的新结构。

- [ ] **Step 7: 提交**

```bash
git add packages/admin/src/identity packages/admin/src/component.ts packages/admin/test/identity-otp.test.ts
git commit -m "feat(admin): add admin OTP services and endpoints"
```

---

### Task 14: 文档同步与全量验证

**Files:**
- Modify: `packages/console/README.md`、`packages/portal/README.md`、`packages/admin/README.md`、`packages/core/README.md`、`CHANGELOG.md`

- [ ] **Step 1: 更新文档**

在每个 README 对应章节补充：

- `packages/core/README.md`：`security.otp` 配置项说明（默认值、含义、仅在开启时强制注册/绑定验证码；密码重置始终需要验证码）。
- `packages/console/README.md`：`OtpService` 通用方法（`sendOtp`/`queryOtp`/`verifyOtp`/`consumeOtp`/`verifyAndConsumeOtp`/`revokeActive`）、`identity.otp.send` 事件契约与外部监听示例（含 `channel` 分支，不记录 `code`）、`PasswordResetService`/`ContactBindingService` 模板与 `IdentityService` 账号标识规则。
- `packages/portal/README.md`：5 个新增端点（`POST /api/auth/register/otp`、`/api/auth/register` 扩展、`/api/auth/contact/otp`、`/api/auth/contact/bind`、`/api/auth/password/forgot`、`/api/auth/password/reset`）与断言“Portal 专属实现使用 `ptl_*` 表”。
- `packages/admin/README.md`：4 个新增端点与“Admin 专属实现使用 `adm_*` 表、不提供自助注册、`AdminUserService` 支持 `phone`”。
- `CHANGELOG.md`：记录 schemaVersion 5、`security.otp` 配置项、OTP 事件契约、新增端点与升级前清理重复邮箱/手机号注意事项。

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

Expected: 全部 PASS；若全量 `pnpm test` 中其它示例/测试因 `SafeUser` 新字段或 `identityOtp` 注入失败，逐项修复断言/装配，不放宽安全语义。

- [ ] **Step 3: 提交**

```bash
git add packages/console/README.md packages/portal/README.md packages/admin/README.md packages/core/README.md CHANGELOG.md
git commit -m "docs: document identity OTP and password reset"
```

---

## 自检清单（执行者收尾前核对）

- [ ] 所有新增/修改服务均未使用 `any` 或 `as never`，相对导入带 `.js`，文件 kebab-case，一个文件一个主导出。
- [ ] `cm_otp` 只存 `code_hash`，明文 code 只出现在 `identity.otp.send` 事件载荷里；日志/审计/错误不含 code。
- [ ] `verifyOtp` 失败计数在事务外持久化；密码重置/绑定/注册的 `consumeOtp` 在事务内条件更新，失败回滚业务写入。
- [ ] 跨 realm（Portal code 在 Admin 校验失败）与跨 purpose/channel 校验均在测试中覆盖。
- [ ] `pnpm typecheck`、`pnpm schema:test`、`pnpm build`、`pnpm lint:arch`、`git diff --check` 均已实际运行通过。
