# 18 工程验收、测试矩阵与研发顺序

## 研发门禁与工作包
|阶段|任务 / 输出|完成条件|
|---|---|---|
|G0 兼容性验证|锁定 Node、pnpm、TS、Cordis、Fastify、MikroORM、Pactor、Vite；版本/许可记录|实体映射三库、EM 隔离、Cordis cleanup、Fastify 同端 Vite/HMR、Pactor starter 协议 fixtures 全通过；失败先 ADR|
|G1 基础内核|base, core runtime/config/logging/i18n；contribution, readiness|纯 API minimal、异常响应、中英日志、资源清理|
|G2 持久化|driver adapters, mapped entities, repository, scope/transaction/migration|三库 CRUD、事务、并发、双端共享 SQLite；无跨域直接表访问|
|G3 服务与安全|API registry, hooks, authn/authz ports, CORS/CSRF, crypto/secret/masking|默认拒绝、未声明路由启动失败、协议测试、安全负例|
|G4 公共领域|Console IAM/tenant/navigation/dictionary/settings/audit、Admin/Portal|角色绑定、数据范围、注册自助、运营受控、审计闭环|
|G5 Web|Pactor adapter, UI modules, same-port host|admin/portal 独立示例前后端运行，页面 DSL 与菜单后端提供|
|G6 扩展交付|manifest、installer、resolver、lock、build/activation、migration lifecycle|ZIP/Git/npm/本地组合安装，无主工程修改；升级、停用、恢复|
|G7 开发工具与发布|CLI、templates、examples、skills、CI|独立仓库消费发布包；双数据库 CI、可复现 release|
|G8 常用扩展|storage S3、cache Redis、scheduler/worker、OIDC/MFA、通知、OTel 等|按实际应用消费者逐个通过契约测试|

G0-G7 是首版完整框架的验收顺序；基础文件、任务、SSE/WS 等有应用需求时在 G3/G4 同步实现，不能以未来功能宣称已交付。P0 安全、权限、日志、国际化、实体、三库、扩展、双端及 Pactor 不可推迟到发布后。非必须分布式治理按需演进。每阶段以可运行 vertical slice 为目标，禁止先建大量空抽象。

## Examples 矩阵
|Example|关键功能|
|---|---|
|minimal|无 DB/HTTP 可装配组件；另有最小 web 页面变体|
|service|HTTP/SSE/WS/文件、异常、日志、CORS|
|console|公共用户/角色/资源/菜单/字典/设置/审计 UI|
|portal|自助注册、成员、租户/空间切换|
|admin + portal|最佳全栈示例；Admin 与 Portal 独立示例、独立部署共库|
|business-extension|独立 CRM 前后端组件|
|extension-installation|ZIP/Git/npm、版本冲突、迁移、停用、卸载|
|extension-composition|多业务平台模拟、可选依赖、公开服务|
|security|越权、CORS、脱敏、加密、轮换|
|pactor-migration|Next starter 契约等价、同端口运行|

## CI 测试矩阵
Vitest：unit、contract、integration、lifecycle；Playwright e2e。SQLite（unit+dev 双进程）+ MySQL/PostgreSQL（真实服务容器/CI），对三库跑相同领域契约；生产库额外账号、池、并发和迁移恢复测试。所有官方可移植扩展在三库上运行；外部扩展声明子集则安装检查拒绝不支持数据库。Linux CI；macOS dev smoke，Windows 路径/脚手架测试；native driver ABI 与 Node version 一致。

|ID|验收条件|测试|
|---|---|---|
|AC01|无源码修改安装完整业务平台|干净应用安装 ZIP/Git/npm 后 API、菜单、页面可访问|
|AC02|依赖/生命周期可靠|环、版本冲突、重复贡献、失败激活、停用依赖、资源释放、重启恢复|
|AC03|无权限路由不上线|所有 route/access 声明检查，匿名/错误 token/错误 realm 拒绝|
|AC04|租户及空间隔离|跨租户/空间/project ID、批量、统计、导出、缓存、搜索均拒绝或正确过滤|
|AC05|角色绑定作用域|跨租户角色不串扰、撤销失效、授权委派禁止提权|
|AC06|敏感数据安全|secret 不明文入库/响应/log，AAD/tag 篡改失败、密钥轮换|
|AC07|统一协议|HTTP error/i18n/Result、SSE 断开、WS 逐消息鉴权、文件失败清理|
|AC08|同源全栈|Vite HMR 与 API 同端口、生产静态托管、DSL 非公开文件、菜单服务端过滤|
|AC09|三库兼容|实体继承、分页、事务、唯一性、迁移、UTC、同库池、SQL 差异|
|AC10|双端独立|Admin/Portal 独立进程、token/DB grants 隔离，Admin 受控共享领域访问|
|AC11|运行可靠|并发 ALS/EM 无串扰、优雅停止、任务 lease、ready fail closed|
|AC12|发布可复现|frozen lock、签名/摘要、离线启动、无默认弱凭据、SBOM/许可|

测试必须断言失败后无数据库副作用、无日志泄漏，不仅检查 HTTP status。性能基准在真实负载记录 P95、吞吐、pool 及内存，不设无依据 SLA；验收前由实际产品定义。安全回归按 OWASP 指导；生产制品每次依赖扫描。架构检查不代替运行时安全测试。
