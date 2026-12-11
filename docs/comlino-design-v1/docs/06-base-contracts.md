# 06 Base 基础契约、国际化、异常与状态码

Base 保持扁平文件：status.ts, exception.ts, response.ts, query.ts, i18n.ts, identity.ts, scope.ts, ownership.ts, context.ts, logging.ts, events.ts, types.ts, index.ts。纯 TS，不依赖 ORM、Cordis、Node-only 模块、Fastify、React。与浏览器、SDK 共享。Core 实现，Service 执行协议映射。

## 状态及异常
HTTP 状态、业务 code、实体状态独立。业务 code 稳定字符串 `NAMESPACE.NAME`，公共 OK，领域自行声明 `defineCodes(namespace, definitions)`，不修改中央枚举。状态描述 {code,httpStatus,messageKey,retryable?}；冲突拒绝启动，发布后 code 不因翻译变化而改变。

|code|HTTP|意义|
|---|---|---|
|OK|200|成功（创建可 201）|
|COMMON.INVALID_ARGUMENT / VALIDATION_FAILED|400|参数错误|
|AUTH.UNAUTHENTICATED / TOKEN_EXPIRED|401|认证失败|
|AUTH.FORBIDDEN / SCOPE.ACCESS_DENIED|403|权限拒绝|
|RESOURCE.NOT_FOUND|404|不存在或需隐藏的越权对象|
|RESOURCE.CONFLICT / VERSION_CONFLICT|409|冲突|
|BUSINESS.RULE_VIOLATION|422|业务规则|
|SERVICE.RATE_LIMITED|429|限流|
|SYSTEM.INTERNAL_ERROR|500|未知异常|
|SERVICE.UNAVAILABLE|503|不可用|
|SERVICE.UPSTREAM_TIMEOUT|504|上游超时|

`ComlinoError extends Error` 含 status, args, cause；BusinessError、ValidationError、AuthenticationError、AuthorizationError、NotFoundError、ConflictError、InfrastructureError 仅按需要派生；不要每个 code 一个 class。未知异常统一安全错误，内部记录堆栈和 requestId，SQL/内部配置/secret 不返回。`args` 白名单避免用户输入作为 HTML。DB 唯一约束等标准化为公共冲突，不能把所有数据库错误都映射成业务冲突。

```ts
throw new BusinessError(CustomerCodes.NAME_EXISTS, { name });
```

## 响应契约
```ts
type Result<T> = { success: true; code: 'OK'; data: T; requestId: string }
  | { success: false; code: string; message: string; requestId: string;
      details?: Array<{ field: string; code: string; message: string }> };
interface PageResult<T> { items: T[]; total: number; page: number; pageSize: number }
```
标准 JSON API 统一包装，HTTP 语义不强制 200；204 无 body。Pactor sitemap/pages/fragments、WS/SSE、第三方协议不强制包装，各自错误适配。分页 page 从 1 开始，默认20、最大200（建议配置），固定稳定排序 + id tie-breaker；Filter/Sort 白名单及参数化，禁止动态 SQL 字符串。Cursor 绑定 scope 和过滤条件，签名防篡改。

## 国际化
Base `I18nMessage {key,args?}`, `I18nText = Record<string,string>`, `LocaleContext {locale,timezone}`。Core 采用成熟库（i18next 等，G0 选定），插件贡献 `resources/i18n/zh-CN.json`、`en-US.json`，键 `extension.domain.key`，默认语言必须完整。优先：明确受支持语言选择 > 用户偏好 > 租户默认 > Accept-Language > app default > 框架默认。时区独立校验 IANA zone，默认 UTC；数据库 UTC，显示 Intl。系统文案存 key，用户生成内容保持原文，确需多语字段用 I18nText。异常、校验、菜单/资源/字典标签、Pactor `${t('key')}` 共用消息命名；技术日志保持稳定非本地化。语言包冲突拒绝或显式限定覆盖，热更新原子替换。Locale/时区从请求或执行上下文取，不改全局默认。

## 其他契约
Principal/Subject、Ownership、Scope、AuthorizationContext 与 FieldPolicy 见 09；Logger 与 AuditEvent 见 11；DomainEvent 含 id,type,version,occurredAt,applicationId,scope,actor,correlationId,payload；Mapper/Codec、PageQuery、IdRequest、TreeNode、SelectOption；ID 生成、日期、脱敏实际实现放 Core，Base 只保留必要类型。敏感上下文不得序列化至公开 DTO。

验收：浏览器构建不引入 Node 库；已知异常中英文输出与 HTTP 对齐；未知错误不泄漏；状态码重复/缺语言检测；原生 Pactor/二进制协议不被 Result 包装；非法分页和排序拒绝。
