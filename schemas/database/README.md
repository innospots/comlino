# 默认数据库结构

本目录保存当前 Comlino 默认数据库（Admin + Portal 共库）的真实表结构，以及可选的初始化数据。
DDL 与 DML 按数据库方言分开，避免把 SQLite 语法直接搬到 MySQL/PostgreSQL。

```text
schemas/database/
  sqlite/
    ddl/
      001_console_schema.sql       # 26 张 Console/共享表
      002_framework_migration.sql  # cm_extension_migration
    dml/
      001_console_seed.sql         # 可选字典/设置示例种子
  mysql/
    ddl/... dml/...
  postgresql/
    ddl/... dml/...
```

## 表清单

默认库包含 26 张业务/框架表 + 1 张迁移记录表：

| 分组 | 表 |
|---|---|
| Admin 身份 | `adm_user`、`adm_credential`、`adm_session` |
| Portal 身份 | `ptl_user`、`ptl_credential`、`ptl_session` |
| IAM | `adm_role`、`adm_role_binding`、`ptl_role`、`ptl_role_binding`、`cm_permission_grant` |
| 租户/空间 | `ptl_tenant`、`ptl_tenant_profile`、`ptl_membership`、`ptl_invitation`、`ptl_workspace`、`ptl_workspace_member`、`ptl_project` |
| 字典/设置 | `cm_dictionary`（字典项存于 `items` 文本列）、`cm_setting` |
| 导航 | `adm_navigation`、`ptl_navigation` |
| 审计 | `adm_operation_log`、`ptl_operation_log`、`adm_login_log`、`ptl_login_log` |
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

停服并备份后，对旧版 Console 库执行对应方言的 `upgrade/console_simplify.sql` 一次，再启动新版应用。脚本将字典项连同 ID、标签、顺序和状态复制进 `cm_dictionary.items`，并撤销引用旧数据策略的 ALLOW 授权，避免去掉限制后扩大权限。需要继续授权时，应按当前可用的租户、工作空间或项目范围重新配置。

`upgrade/console_simplify.sql` 是历史迁移：其中 `data_policy_id` 只用于清理旧授权，当前 schema 不再有数据策略表或字段。脚本保留旧表供核对和归档；新建数据库只执行下方的 DDL。

已有库新增工作空间成员功能时，执行对应方言的 `upgrade/workspace_members.sql` 一次。

## 使用 DDL

SQLite：

```bash
sqlite3 data/application.db < schemas/database/sqlite/ddl/001_console_schema.sql
sqlite3 data/application.db < schemas/database/sqlite/ddl/002_framework_migration.sql
```

MySQL：

```bash
mysql -u <user> -p <database> < schemas/database/mysql/ddl/001_console_schema.sql
mysql -u <user> -p <database> < schemas/database/mysql/ddl/002_framework_migration.sql
```

PostgreSQL：

```bash
psql -U <user> -d <database> -f schemas/database/postgresql/ddl/001_console_schema.sql
psql -U <user> -d <database> -f schemas/database/postgresql/ddl/002_framework_migration.sql
```

生产环境必须由 migration owner 账号执行，应用启动不自动修改 DDL。

## 使用 DML

`001_console_seed.sql` 是**可选示例种子**，使用 `example-saas` 作为 applicationId，
写入默认字典（record-status/member-status）和设置（分页大小、文件上限、默认 locale）。
实际应用可以：

- 修改 `application_id` 后执行；或
- 删除该文件，由运行时 `DictionaryService.sync()` / `SettingsService.sync()` 从贡献定义同步；
- 将应用自己的种子放在 `database/seed` 或迁移任务中。

DML 使用各数据库的幂等语法（SQLite `insert or ignore`、MySQL `insert ignore`、
PostgreSQL `on conflict do nothing`），重复执行安全。

## 生成与校验

DDL 由当前 ORM 实体生成，不能手工当作唯一事实来源：

```bash
pnpm build
pnpm schema:generate
pnpm vitest run tests/database-schema.test.ts
```

`pnpm schema:generate` 同时同步 `packages/cli/templates/database/`，供
`comlino create` 复制到新工程的 `database/schema/<dialect>/{ddl,dml}`。测试会校验
仓库 schema 与 CLI 模板完全一致；新增/修改 DDL 后不要只改其中一份。

- SQLite 的 `001_console_schema.sql` 直接来自 MikroORM SchemaGenerator；
- MySQL/PostgreSQL 从同一份 entity metadata 映射列类型、索引和唯一约束；
- 索引名按方言长度截断（MySQL 64、PostgreSQL 63），并加 hash 后缀避免冲突；
- 新增实体/字段后应同时提交生成的三个方言 DDL 和迁移变更。

注意：结构 Schema 校验不等于数据库行为验证。真实 MySQL/PostgreSQL 的账号授权、
连接池、DDL 非事务性、备份恢复仍需 CI 集成测试。
