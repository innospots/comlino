# 01 总体架构与建设边界

版本：1.0-design（2026-12-03）。本文及同目录规范是工程建设基线，不代表已实现的框架。MUST/必须为验收项；SHOULD/建议允许 ADR 记录例外；MAY/可选按应用启用。

## 产品目标
Comlino 是基于 TypeScript 的企业全栈组合式扩展框架。应用通过组件和业务扩展组合，不 Fork 框架；业务人员只实现领域字段、规则、接口和页面。知识库、Capability Builder、Agent Builder、用户运营、报表、本体构建等独立产品可各自作为插件交付，也可独立部署并以连接器接入。框架不内置这些业务产品，不实现 Agent/Capability 执行沙箱、知识检索引擎、支付、计费、工作流、分布式事务或自制 ORM/DSL/DI。

## 决策基线
|编号|决策|状态|
|---|---|---|
|A01|Cordis 是唯一进程内组件/DI/生命周期运行时；不复制其机制|确定|
|A02|Fastify 作为默认服务适配；业务只使用 Service 注册入口|确定方向，锁版本验证|
|A03|Pactor Modules 保持原规范；Vite 构建浏览器运行时；页面 DSL 在后端|确定|
|A04|每个应用一个 Node HTTP 服务/端口/部署包；Admin 和 Portal 独立部署、共享一物理业务库|确定|
|A05|SQLite 本地开发；MySQL、PostgreSQL 测试与生产；统一逻辑模型及前缀|确定|
|A06|MikroORM 为首选 PoC，满足映射继承；失败时以 ADR 评估 TypeORM 或 Kysely；不并建两套|待验证|
|A07|仅可信代码进程内扩展；完整扩展默认部署时激活，不承诺任意热加载|确定|
|A08|pnpm workspace、TypeScript ESM、Node 受支持 LTS（建议 24，实际依赖交集锁定）|建议，G0 锁定|
|A09|Pino 结构化日志、JSON Schema/Ajv 校验、OpenAPI/Scalar、Vitest/Playwright|建议，G0 锁定|
|A10|Base 零运行时中间件，Core 技术能力，Console 公共业务；不单设 Domains/Runtime/Database 层|确定|
|A11|MIT 为拟定框架许可证，发布前核查依赖许可及命名|建议|

```mermaid
flowchart TB
  A[Admin application] --> X[Extensions assembler]
  B[Portal application] --> X
  X --> C[Console / Admin / Portal components]
  X --> D[Business extensions]
  C --> S[Service contracts and HTTP adapter]
  D --> S
  C --> K[Core components]
  D --> K
  S --> K
  K --> Z[Base contracts]
  K --> R[Cordis]
  X --> W[Web / Pactor adapter]
  W --> S
  W --> P[Pactor modules]
  K --> DB[(Shared database)]
```

## 不变量
- Package 是发布单元，Component 是 Cordis 装配单元，Contribution 是向能力注册定义，Extension 是可安装交付单元，Pactor Module 是前端装配单元；四者不要求一一对应。
- 基础能力全部由框架提供实现或标准端口及官方适配；按需装配。纯契约不做插件；无 Web 的服务不安装 UI；没有数据库的服务不加载 ORM。
- 依赖上层指向下层；插件间走公开领域服务/事件/API，不访问他人内部表或私有 Repository。禁止跨领域 JOIN、跨领域外键及跨库事务。允许同一库的受控领域服务共享一个事务。
- Scope 不是角色，菜单不是授权，Context 不是安全沙箱。默认拒绝。所有业务入口显式声明访问策略，业务服务和 Repository 强制数据范围。
- 生产默认不可变部署；安装和激活分开，数据库迁移由一个独立部署任务执行；不在启动时联网或自动执行任意安装脚本。

## 部署结构
```mermaid
flowchart LR
  U[运营人员] --> A[Admin: Fastify + Cordis + Pactor assets]
  V[租户用户] --> P[Portal: Fastify + Cordis + Pactor assets]
  A -->|Admin DB account| DB[(One physical database)]
  P -->|Portal DB account| DB
  M[Migration job] --> DB
  A -.optional.-> E[External service]
  P -.optional.-> E
```
本地两个进程共享同一绝对 SQLite 文件路径，生产两个进程使用各自受限账号连接同一 MySQL 或 PostgreSQL。连接池在单进程/同数据库身份内复用。没有独立 Web Server、Next.js 运行端、必需 Nginx。可选 TLS 终止、负载均衡不改变应用形态。

## 参考与事实边界
Nexus 参考其基础层、领域和最小依赖设计；不照搬 Java 源码。Pactor README 已确认 Next starter 的 server/yaml 及 bootstrap/pages 协议，详细 Module Pack 版本契约需在 G0 获取源码锁定。MikroORM 当前文档支持映射继承、请求级 identity map 与迁移；不同数据库的 DDL 并不完全可移植。见 [参考资料](20-references.md)。
