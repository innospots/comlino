# 默认数据库结构

本目录保存当前 Comlino 默认数据库（Admin + Portal 共库）的权威脚本：
`latest/` 是全新安装的全量快照，`versions/` 是已有数据库按日期顺序执行的增量升级版本。
DDL 与 DML 按数据库方言分开，避免把 SQLite 语法直接搬到 MySQL/PostgreSQL。

版本管理的规范定义以
[数据库 Schema 版本管理](../../skills/cml-check/references/database-schema.md) 为准；
本文件提供操作说明与当前版本清单。

```text
schemas/database/
  latest/                          # 最新全量快照（新库安装只执行这里，由生成脚本维护）
    manifest.json                  # schemaVersion / versionId / 文件校验和
    sqlite/
      ddl/
        001_console_schema.sql     # 27 张 Console/共享表
        002_framework_migration.sql # cm_extension_migration
      dml/
        001_console_seed.sql       # 可选字典/设置示例种子
    mysql/...
    postgresql/...
  versions/                        # 只追加、不可修改的日期版本
    index.json                     # 版本顺序（schemaVersion）与三方言校验和
    2026-12-10_01-console-simplify/
      manifest.json
      sqlite/upgrade.sql
      mysql/upgrade.sql
      postgresql/upgrade.sql
    2026-12-10_02-workspace-members/
      ...
    2026-12-15_01-session-scope/
      ...
    2026-12-21_01-password-change-required/
      ...
    2026-12-25_01-identity-otp/
      ...
    2026-12-26_01-admin-user-type-realm/
      ...
```

版本管理约定：

- `latest/` 只服务全新安装，由 `pnpm schema:generate` 从 ORM 实体生成，不手工编辑。
- `versions/<YYYY-MM-DD>_<NN>-<slug>/` 只服务已有库升级；目录按字典序和执行顺序一致。
- 每个日期版本必须同时包含三方言 `upgrade.sql` 与 `manifest.json`；`schemaVersion`
  从 1 连续递增，`fromSchemaVersion` / `toSchemaVersion` 与相邻版本首尾相接。
- 已发布的历史版本不可修改：`manifest.json` 记录各文件 `sha256:<hex>` 校验和，
  `versions/index.json` 汇总全部版本；生成与测试都会校验，发现不一致直接失败。
  需要修正历史行为时只能追加新的日期版本。
- `latest/manifest.json` 的 `schemaVersion` / `versionId` 与 `versions/index.json`
  保持一致，并记录 latest 快照自身的文件校验和。

## 表清单

默认库包含 27 张业务/框架表 + 1 张迁移记录表：

| 分组 | 表 |
|---|---|
| Admin 身份 | `adm_user`（含用户类型 `user_type` 默认 `opt` 与预留 `realm`，均有索引）、`adm_credential`、`adm_session` |
| Portal 身份 | `ptl_user`、`ptl_credential`、`ptl_session` |
| IAM | `adm_role`、`adm_role_binding`、`ptl_role`、`ptl_role_binding`、`cm_permission_grant` |
| 租户/空间 | `ptl_tenant`、`ptl_tenant_profile`、`ptl_membership`、`ptl_invitation`、`ptl_workspace`、`ptl_workspace_member`、`ptl_project` |
| 字典/设置 | `cm_dictionary`（字典项存于 `items` 文本列）、`cm_setting` |
| 导航 | `adm_navigation`、`ptl_navigation` |
| 审计 | `adm_operation_log`、`ptl_operation_log`、`adm_login_log`、`ptl_login_log` |
| OTP | `cm_otp` |
| 迁移 | `cm_extension_migration` |

当前实现没有持久化 `cm_extension_activation` / `cm_extension_operation`：激活状态由
`ActivationManager` 在进程内维护，操作记录由 CLI `OperationLog` 维护；这两张表属于后续
部署控制面扩展，不在“当前默认库”DDL 中伪造。

设计说明：

- 没有跨领域物理外键；领域引用由服务层验证。
- `adm_*` 只属于 Admin 身份域，`ptl_*` 只属于 Portal；共享目录/数据使用 `cm_*`。
- 所有 scope 字段均有索引；唯一约束覆盖 `(application_id, realm, code)`、
  `(application_id, realm, scope_key, key)`、`(application_id, type, identifier)` 等关键键。
- 时间字段统一 UTC；MySQL 使用 `datetime(3)`，PostgreSQL 使用 `timestamptz`，
  SQLite 使用 `datetime` 文本。
- JSON 字段：SQLite `json`（TEXT affinity），MySQL `json`，PostgreSQL `jsonb`。
- 主键统一为 `VARCHAR(32)`，值格式为 `<3 位业务前缀>_<12 位 Base36 Snowflake>`（16 位）；
  例如 `usr_...`、`tnt_...`、`dic_...`。
  具体前缀由各实体类的 `static idPrefix()` 定义，说明见 `packages/core/README.md` 的“主键 ID 规则”。
- 所有字符串列长度使用 2 的幂（8/16/32/64/128/256/512/1024）；`createOrm()` 会拒绝
  非 2 的幂长度。SQLite 使用 TEXT affinity，不强制长度，但逻辑规范一致。
- 布尔字段：SQLite/MySQL 使用整数表示，PostgreSQL 使用 `boolean`。

## 升级已有数据库

停服并备份后，按 `versions/index.json` 中 `schemaVersion` 顺序，对旧库依次执行尚未应用
的日期版本；每个版本使用对应方言的 `upgrade.sql`，只执行一次。当前 `comlino db migrate`
负责框架基线与扩展迁移，Console 日期版本由 migration owner 独立执行。

历史版本与用途：

| schemaVersion | 日期版本 | 方言脚本 | 说明 |
|---|---|---|---|
| 1 | `2026-12-10_01-console-simplify` | `versions/2026-12-10_01-console-simplify/<dialect>/upgrade.sql` | 将字典项连同 ID、标签、顺序和状态复制进 `cm_dictionary.items`，并撤销引用旧数据策略的 ALLOW 授权，避免去掉限制后扩大权限；需要继续授权时按当前可用的租户、工作空间或项目范围重新配置 |
| 2 | `2026-12-10_02-workspace-members` | `versions/2026-12-10_02-workspace-members/<dialect>/upgrade.sql` | 新增 `ptl_workspace_member` 表及索引 |
| 3 | `2026-12-15_01-session-scope` | `versions/2026-12-15_01-session-scope/<dialect>/upgrade.sql` | 为 `ptl_session` / `adm_session` 增加数据域字段并将存量 session 的 `scope_version` 标记为 `-1` |
| 4 | `2026-12-21_01-password-change-required` | `versions/2026-12-21_01-password-change-required/<dialect>/upgrade.sql` | 为 `adm_user` / `ptl_user` 增加 `password_change_required` 标记，用于默认密码与管理员重置后的强制改密（存量用户默认 false） |
| 5 | `2026-12-25_01-identity-otp` | `versions/2026-12-25_01-identity-otp/<dialect>/upgrade.sql` | 新增 `cm_otp` 表及索引；为 `adm_user` / `ptl_user` 增加 `phone_normalized` 字段以及 `(application_id, email_normalized)`、`(application_id, phone_normalized)` 唯一索引。升级前必须清理重复邮箱/手机号，否则唯一索引创建失败 |
| 6 | `2026-12-26_01-admin-user-type-realm` | `versions/2026-12-26_01-admin-user-type-realm/<dialect>/upgrade.sql` | 为 `adm_user` 增加用户类型 `user_type`（默认 `opt`，表示运营后端，使用端可自由设定）和预留生效范围域 `realm`（可空），并分别为两列建立索引；存量用户自动获得默认 `opt` 与空 `realm` |

执行 `2026-12-25_01-identity-otp` 前，先检查 `adm_user`、`ptl_user` 是否存在重复的
`email_normalized` / `phone_normalized`（`not null` 范围），并人工合并或清空重复联系方式后再
创建唯一索引：

```sql
select application_id, email_normalized, count(*) from adm_user where email_normalized is not null group by application_id, email_normalized having count(*) > 1;
select application_id, phone_normalized, count(*) from adm_user where phone_normalized is not null group by application_id, phone_normalized having count(*) > 1;
select application_id, email_normalized, count(*) from ptl_user where email_normalized is not null group by application_id, email_normalized having count(*) > 1;
select application_id, phone_normalized, count(*) from ptl_user where phone_normalized is not null group by application_id, phone_normalized having count(*) > 1;
```

`2026-12-10_01-console-simplify` 是历史迁移：其中 `data_policy_id` 只用于清理旧授权，
当前 schema 不再有数据策略表或字段。脚本保留旧表供核对和归档；新建数据库只执行 `latest/`
下的 DDL。

## 使用 DDL

全新安装使用 `latest/`；已有数据库使用 `versions/` 中尚未执行的版本。

SQLite：

```bash
sqlite3 data/application.db < schemas/database/latest/sqlite/ddl/001_console_schema.sql
sqlite3 data/application.db < schemas/database/latest/sqlite/ddl/002_framework_migration.sql
```

MySQL：

```bash
mysql -u <user> -p <database> < schemas/database/latest/mysql/ddl/001_console_schema.sql
mysql -u <user> -p <database> < schemas/database/latest/mysql/ddl/002_framework_migration.sql
```

PostgreSQL：

```bash
psql -U <user> -d <database> -f schemas/database/latest/postgresql/ddl/001_console_schema.sql
psql -U <user> -d <database> -f schemas/database/latest/postgresql/ddl/002_framework_migration.sql
```

生产环境必须由 migration owner 账号执行，应用启动不自动修改 DDL。

## 使用 DML

`latest/<dialect>/dml/001_console_seed.sql` 是**可选示例种子**，使用 `example-saas` 作为
applicationId，写入默认字典（record-status/member-status）和设置（分页大小、文件上限、
默认 locale）。实际应用可以：

- 修改 `application_id` 后执行；或
- 删除该文件，由运行时 `DictionaryService.sync()` / `SettingsService.sync()` 从贡献定义同步；
- 将应用自己的种子放在 `database/seed` 或迁移任务中。

DML 使用各数据库的幂等语法（SQLite `insert or ignore`、MySQL `insert ignore`、
PostgreSQL `on conflict do nothing`），重复执行安全。

## 新增日期版本

1. 新建 `versions/<YYYY-MM-DD>_<NN>-<slug>/`，并补齐 `sqlite/upgrade.sql`、
   `mysql/upgrade.sql`、`postgresql/upgrade.sql`。
2. 在该目录写 `manifest.json`，字段包括 `id`（与目录同名）、`schemaVersion`（上一版本 + 1）、
   `date`（与目录日期一致）、`description`、`fromSchemaVersion`、`toSchemaVersion`、
   `breaking`、`files` 与三方言 `checksums`（`sha256:<64 位 hex>`）。
3. 同步 ORM 实体变更，确保 `latest/` 全量快照包含升级后的最终结构。
4. 执行 `pnpm build && pnpm schema:generate`：校验历史版本不可变与版本号连续，刷新
   `versions/index.json`、`latest/manifest.json`，并同步 `packages/cli/templates/database/`。
5. 执行 `pnpm schema:test` 验证快照、校验和、模板与日期版本索引。

## 生成与校验

DDL 由当前 ORM 实体生成，不能手工当作唯一事实来源：

```bash
pnpm build
pnpm schema:generate
pnpm vitest run tests/database-schema.test.ts
```

`pnpm schema:generate` 生成 `schemas/database/latest/` 三方言脚本与 `latest/manifest.json`，
校验 `versions/` 历史版本校验和并重写 `versions/index.json`；同时把 `latest/` 内容同步到
`packages/cli/templates/database/`，供 `comlino create` 复制到新工程的
`database/schema/`。测试会强制 `latest/` 与 CLI 模板完全一致；新增/修改 DDL 后不要只改
其中一份。

- SQLite 的 `001_console_schema.sql` 直接来自 MikroORM SchemaGenerator；
- MySQL/PostgreSQL 从同一份 entity metadata 映射列类型、索引和唯一约束；
- 索引名按方言长度截断（MySQL 64、PostgreSQL 63），并加 hash 后缀避免冲突；
- 新增实体/字段后应同时提交生成的三个方言 `latest/` 快照、对应日期版本的增量迁移脚本、
  `manifest.json` 与 `versions/index.json`。

注意：结构 Schema 校验不等于数据库行为验证。真实 MySQL/PostgreSQL 的账号授权、
连接池、DDL 非事务性、备份恢复仍需 CI 集成测试。
