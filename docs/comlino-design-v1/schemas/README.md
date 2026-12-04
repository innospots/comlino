# Schema 使用规范

JSON Schema Draft 2020-12；`$id` 使用设计阶段保留的 example 域名，不需联网。Ajv 2020 或等价校验器。所有配置先合并/插值再校验，禁止未知字段；生产额外执行语义规则。`extension.schema.json` 校验发布 Manifest，`extensions.schema.json` 校验期望配置，`extension-lock.schema.json` 校验实际锁定记录，`application.schema.json` 校验完整运行配置（不校验单独 overlay），`access-policy.schema.json` 与 `data-policy.schema.json` 校验访问声明及结构化数据策略。Pactor DSL/Module manifest 由 Pactor 官方校验器负责，不在此重复。

语义校验必须另行实现：SemVer range、路径/realpath、文件摘要与签名、目标及依赖图、重复 ID、数据 predicate 字段/复杂度/值数（eq 仅一项）、CUSTOM 必须有谓词、服务端 scope hierarchy、生产 TLS/密钥、CORS origin 格式及 Cookie SameSite 配合、配置文件路径相对 app root。JSON Schema 通过不代表安全通过。`reference/extension.yaml` 是发布期结构示例，所指 dist 文件要在实现后生成；空 lock 示例不伪造 hash。版本范围示例不是上游精确版本锁。
