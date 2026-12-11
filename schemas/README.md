# Schema 目录

本目录分为两类：

```text
schemas/
  config/                 # 配置/Manifest 的 JSON Schema
    application.schema.json
    extension.schema.json
    extensions.schema.json
    extension-lock.schema.json
    access-policy.schema.json
    data-policy.schema.json
    resource-declaration.schema.json
  database/               # 默认数据库 DDL/DML
    README.md
    sqlite/{ddl,dml}/
    mysql/{ddl,dml}/
    postgresql/{ddl,dml}/
```

## config

`config/*.schema.json` 是设计基线中的 Draft 2020-12 JSON Schema，用于：

- 应用配置 `application.<profile>.yaml`；
- 扩展 Manifest、期望状态 `extensions.yaml`、锁文件；
- Access/Data Policy 的结构校验。

运行时在 `packages/{core,extensions}/src/**/*.schema.ts` 内嵌生成副本，避免 package
消费者依赖仓库相对路径。设计基线变化时需同步两处。结构校验不能替代语义校验
（SemVer、文件存在、realpath 安全、签名、数据库支持等）。

## database

`database/<dialect>/ddl` 保存默认 Admin + Portal 共库的建表语句；`database/<dialect>/dml`
保存可选的幂等种子数据。SQLite 已由 `tests/database-schema.test.ts` 实际执行验证；
MySQL/PostgreSQL 需要真实服务在 CI 中验证。

重新生成：

```bash
pnpm build
pnpm schema:generate
```

详见 [`database/README.md`](database/README.md)。
