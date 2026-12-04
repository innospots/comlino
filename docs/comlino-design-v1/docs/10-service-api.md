# 10 Service 统一接口、拦截器与通信协议

## API 开发规范
Fastify 负责 HTTP 路由、schema 验证、hooks、插件封装；不自建路由引擎。业务使用 `ctx.api.register(definition)`（拟定），包含 id、method、path、access、schema、audit、responseMode、handler；API prefix `/api/<domain>/...`，资源 code `<extension>.<entity>:<action>`。REST 资源名稳定，OpenAPI 自动生成，Scalar docs 可在生产禁用或鉴权。所有 public/authenticated/resource/service/internal 路由显式声明；internal 仍需要服务认证及网络策略。框架自身静态/health/docs/OPTIONS 也通过受控路由策略登记。启动 `onRoute` 核查全局路由（考虑 Fastify 封装、自动 HEAD 等），没有声明拒绝 ready，禁止业务直接使用原生 Fastify 注册绕过。Endpoint 仅协议/DTO 转换，领域规则在 Service，数据过滤在 Repository。

```ts
ctx.api.register({ id:'crm.customer.list', method:'GET', path:'/api/crm/customers',
  access:{type:'resource',resource:'crm.customer:list',scope:'tenant'},
  schema:{ querystring: PageQuerySchema, response: CustomerPageSchema },
  handler: req => ctx.customers.page(req.authorization, req.query)
});
```

## 拦截顺序
```mermaid
flowchart TD
  A[Request ID / ALS / transport limits] --> B[CORS preflight or normal request]
  B --> C[Authentication + realm]
  C --> D[Parse and validate input]
  D --> E[Resolve scope / membership]
  E --> F[Resource authorization / field policy]
  F --> G[Service policy / Scoped repository]
  G --> H[DTO whitelist / masking / serialize]
  H --> I[Audit outcome + access log]
  C -.-> X[Unified exception mapping]
  D -.-> X
  E -.-> X
  F -.-> X
  G -.-> X
  X --> I
```
Fastify hooks: onRequest 初始化 request context、认证及限制；preParsing body limit，preValidation/preHandler 校验后解析依赖参数的 scope/resource；handler 调用 service；preSerialization/onSend 执行 DTO 与 masking；onError/response completion/abort 统一日志审计，once guard 避免重复。异常处理器必须覆盖认证失败、校验失败、未找到和 handler 错误；已发送响应不能改 HTTP 状态。SSE/WS 单独适配。业务拦截器可以附加限制，不可覆盖强制安全顺序。授权前不执行有副作用 handler。验证通过的 schema 不等于授权。

## 协议
|协议|约束|
|---|---|
|HTTP JSON|Result 契约，HTTP status 真实；schema allowlist，校验和响应过滤|
|SSE|握手鉴权，text/event-stream，心跳、事件 id、终止/错误事件；断开取消，重连语义显式；不保留长事务|
|WebSocket|握手身份、Origin、消息 schema 与逐操作资源权限、消息尺寸/频率限制、授权撤销关闭|
|上传|multipart 流式，尺寸/类型/并发限制，失败清理，防压缩炸弹|
|下载|授权后 stream，Range 可选，安全文件名；发送后失败终止流并审计|
|任务/内部调用|ExecutionContext 服务身份、授权上下文、deadline、取消；不得通过直接 Service 调用绕过权限|
|第三方协议|原生响应适配，仍经过安全、审计、脱敏|

## 治理
RequestId 可信生成，外来 correlation ID 验证长度/字符；Trace ID OTel 可选。Pino 与 Fastify 共用 logger 机制。Body、query、headers 限制；timeout/AbortSignal，幂等操作有限重试；限流按 IP/用户/租户/route，集群选 Redis 等。Idempotency-Key 按 app/realm/actor/scope/route 命名，存请求摘要，冲突 409，结果与副作用一致；过期及并发处理。服务间认证选短时 JWT/mTLS/HMAC（按协议）；HMAC 防重放 timestamp/nonce、签规范化 method/path/body digest，nonce 原子登记，TLS 必需；不自行开发 ECDHE 等传输加密协议。健康检查 liveness 不泄露详情，readiness 检查依赖/迁移/扩展，draining false。

## CORS
默认 same-origin，`server.cors.enabled=false`；按精确 origin allowlist 开启，methods/allowedHeaders/exposedHeaders/credentials/maxAge 见 schema。credentials=true 禁止 wildcard，禁止任意反射 Origin 或危险正则；OPTIONS 不要求登录，但实际请求必须鉴权。浏览器 CORS 不限制 server-to-server，也不能替代 CSRF。WebSocket 单独 Origin 校验。Cookie Secure/HttpOnly/SameSite，跨站 cookie 需明确配置并 CSRF token+Origin 校验；同源也应防 CSRF。插件只声明需求，不得放宽应用级策略。`@fastify/cors` 适配按锁版本测试。

## 验收
所有 route 通过声明检查；未认证/越权/schema 错误不执行业务；预检不触发业务，跨域禁任意凭据；错误映射、中英消息、requestId 一致；流取消、WS 撤权、超时、上传失败清理、限流、并发上下文、审计 exactly-once 逻辑去重。
