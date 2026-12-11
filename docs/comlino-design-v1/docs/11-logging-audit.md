# 11 日志、审计与可观测性

技术日志与业务审计必须独立。Base Logger/AuditEvent 契约，Core Pino 实现及 context，Service 自动访问/异常日志，Console audit 领域持久化和公共管理页。无需每个模块独立 logger 引擎或将所有日志入库。

|日志|默认输出|内容|
|---|---|---|
|Application/Component|stdout JSON；dev pretty|启动/停止、业务处理、异常|
|Access/Integration|stdout|route 模板、status、code、耗时|
|Database|stdout（慢查询可选）|错误类别、耗时，不记录参数默认|
|Execution|stdout/可选任务记录|executionId、阶段、状态|
|Operation/Login/Security Audit|业务数据库|操作者、目标、行为、结果、范围|

`ctx.logging.get('crm.customer')` 返回 scoped Logger（trace/debug/info/warn/error/fatal/child），自动附加 timestamp UTC, level, applicationId, realm, instanceId, component, requestId, traceId, executionId, userId, tenantId, workspaceId, projectId, code, durationMs。ALS 按请求取动态上下文，不在全局 logger 改用户属性。字段保留名禁止覆盖，错误 cause stack 内部安全序列化。请求及响应 body 默认不记录，URL query、header、cookie、SQL 参数和错误内容均需脱敏；配置不允许关闭强制 secret redaction。日志输出默认 stdout，文件模式可选 rotation/权限/磁盘预算；集中日志用外部采集（OTel/Loki 等），框架不建设检索平台。

## 审计声明
`audit:{action:'UPDATE',resource:'crm.customer',descriptionKey:'crm.audit.update',targetId:'params.id',captureFields:['name'],recordFailure:true}`。框架自动采集 actor、实际 scope、目标资源 ID、requestId、traceId、code、success、duration、time、policyVersion；敏感字段白名单且脱敏，默认不存 body。非 HTTP 任务 `ctx.audit.record(event,executionContext)`；审计事件用稳定 eventId 或请求+操作去重，重试不重复写。

关键成功审计同库事务写入，不能只依赖响应结束 hook；回滚/拒绝/登录失败独立写；响应结束补充访问结果时按 eventId 更新/关联，不与业务成功记录混淆。审计写入失败策略：关键安全操作 fail closed，普通技术日志故障降级并告警；不能吞掉异常。敏感密钥访问、角色变更、租户运营、扩展安装/升级、数据导出必须审计。不记录真实 secret。只追加/受控保留清理，普通用户不能改删，按需求外部防篡改归档。保留期限配置，180 天仅示例。

## 数据与 UI
`adm_operation_log`, `adm_login_log`, `ptl_operation_log`, `ptl_login_log`, `cm_security_event`；按 app/realm/tenant/time 索引，Portal 本人或授权租户范围，Admin 受控运营权限。公共 UI（Admin/Portal）审计列表、详情、时间/用户/模块/结果过滤、脱敏差异、受权导出。无权查看的字段不返回；不开放默认技术日志查询页面。Trace/Metrics P1，至少 request count/error/duration、pool active、扩展 ready、任务失败；禁止高基数敏感标签。

## 验收
正常请求/401/403/400/500、事务回滚、并发请求、SSE/WS abort、任务失败、角色撤销、secret 使用、安装失败均记录一次正确语义；日志/审计脱敏、导出权限、保留清理和审计写入故障测试。
