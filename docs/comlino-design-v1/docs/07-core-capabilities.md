# 07 Core 公共技术能力与配置

## 技术组件清单
|组件|公共能力|默认与扩展|
|---|---|---|
|runtime|启动、贡献注册、就绪、停止|薄封装 Cordis|
|config|YAML、环境覆盖、schema、secret ref|必须|
|database/entity/repository|连接、继承映射、CRUD、作用域、事务、迁移|有 DB 时启用|
|logging|结构化 logger、上下文、脱敏|Pino|
|i18n|消息资源、翻译及 locale|必须|
|security|crypto、key、secrets、masking、字段分类|见 12|
|storage|文件流、对象 key、元数据引用、本地存储|S3 可选 provider|
|cache|get/set/delete/TTL、命名空间|本地默认，Redis 可选|
|scheduler|定时、单次、周期、取消、租约|单机默认，集群持久化适配|
|watcher/executor|有界并发、取消、进度、重试|按需，不做通用工作流|
|events|Cordis 进程内事件，可靠跨进程可选|需可靠时 outbox|
|http client|超时、取消、有限重试、错误转换|标准 fetch/成熟库|
|data exchange|CSV/JSON、Excel 导入导出、流式|按需，遵守 scope/字段权限|

基础组件全部由框架提供，不要求业务开发者重复实现。可选能力有真实消费者时再实现，不引入无必要独立中间件。settings/dictionary 持久化业务定义归 Console；Core 配置是启动级技术配置，避免职责重复。

## 多环境配置
`application.yaml` 基础 → `application.<profile>.yaml` 覆盖 → 显式环境变量/CLI 白名单覆盖。深合并对象、数组整体替换，未知键拒绝，生产禁止从不可信路径加载配置；`${ENV_VAR}` 插值缺失即失败，不静默使用空字符串；Secret 值不进入可公开配置。配置路径相对于应用根，双端 SQLite 通过共同绝对 APP_DATA_DIR 解析。profile=dev/test/prod 与 driver 独立，test/prod 禁 SQLite（测试单元 profile 例外）。参考 `schemas/application.schema.json`、`reference/config/`；验证在合并和插值后进行。数据库 URL 可选适配但不同时和结构化 connection 使用，本版示例统一结构化配置。

|配置类别|来源|动态修改|
|---|---|---|
|技术启动配置|文件、环境、Secret Provider|重启|
|业务系统/租户设置|Console settings|受权在线更新、版本失效|
|用户偏好|用户资料|在线|
|敏感配置|secretRef|受控轮换|

设置键由扩展声明 type/default/scope/validator；数据库只保存值。tenant override > application default > definition default，不能覆盖安全底线。

## 文件与资源
Core StorageProvider 接口 `put(stream, key)`, `get(key, range?)`, `delete(key)`, `stat(key)`；Console File 负责 meta {id,scope,ownerId,key,size,mime,digest,status,createdAt}，调用时授权，业务只保存 resourceId。路径不能来自未经清理文件名；随机 key、限制大小、MIME sniff、上传临时状态、失败清理、校验哈希；下载授权后流式传输，Content-Disposition 安全编码，危险内容默认 attachment，公开 URL/签名 URL 仅短时受控。不同 scope 文件不可互换。可选病毒扫描、隔离区。

## 缓存/任务/事件
缓存 key 至少 app/realm/extension/tenant/必要 scope/权限版本，禁止缓存 secret 明文。变更权限、成员、scope 时失效，敏感权限不依赖长 TTL。调度定义 owner、id、cron/timezone、执行身份、scope、并发及超时；每次运行新 ExecutionContext；集群要 lease/fencing 或外部调度，不默认每节点执行同一任务；失败重试只对幂等工作，记录任务状态。停用组件停止新任务并等待/取消。进程内事件不是持久可靠消息；跨进程可靠交付使用同库 outbox + 幂等消费，避免跨库事务。外部 HTTP 连接限制、SSRF/域名策略、超时和重试，禁止透传用户 Authorization。

## 验收
配置优先级、未知键、缺 secret、资源释放、权限缓存失效、文件越权/路径穿越、任务取消、调度重复执行、外部调用超时。可选组件未启用时业务通过 inject 明确失败或声明降级，不得出现未定义服务运行中才发现。
