# Comlino 开发设计规范 · v1.0-design

2026-12-03 | 工程建设基线（非已实现产品）

本设计以应用快速建设为目标：Cordis 全插件化服务端、Pactor Modules 前端、前后端同服务；Admin/Portal 独立部署、同库；SQLite 本地开发、MySQL/PostgreSQL 测试生产。基础框架保持少量 Package，公共能力完整且按需装配。知识库、能力/Agent 构建、运营、报表、本体等产品作为独立全栈扩展，不内置业务产品。

## 文档导航
|编号|设计分册|
|---|---|
|01|[01 总体架构与建设边界](docs/01-architecture.md)|
|02|[02 Monorepo、Package 与工程规范](docs/02-engineering.md)|
|03|[03 Cordis 组件装配与贡献机制](docs/03-component-runtime.md)|
|04|[04 扩展工程、发布包与 Manifest](docs/04-extension-package.md)|
|05|[05 扩展安装、配置、激活、升级与卸载](docs/05-extension-lifecycle.md)|
|06|[06 Base 基础契约、国际化、异常与状态码](docs/06-base-contracts.md)|
|07|[07 Core 公共技术能力与配置](docs/07-core-capabilities.md)|
|08|[08 数据库无关、实体继承与持久化](docs/08-persistence.md)|
|09|[09 身份、角色、资源、绑定、权限与 DataScope](docs/09-authorization-scope.md)|
|10|[10 Service 统一接口、拦截器与通信协议](docs/10-service-api.md)|
|11|[11 日志、审计与可观测性](docs/11-logging-audit.md)|
|12|[12 安全基础：脱敏、加密解密、密钥及凭据](docs/12-data-protection.md)|
|13|[13 Console 公共企业领域与数据模型](docs/13-console-domains.md)|
|14|[14 Admin / Portal 多租户与双端运营](docs/14-admin-portal.md)|
|15|[15 Pactor 全栈、Modules 与服务端 DSL](docs/15-pactor-web.md)|
|16|[16 CLI、工程脚手架与开发者体验](docs/16-cli-scaffold.md)|
|17|[17 最佳实践示例：企业业务工作台](docs/17-best-example.md)|
|18|[18 工程验收、测试矩阵与研发顺序](docs/18-tests-roadmap.md)|
|19|[19 多环境、构建部署、发布及版本治理](docs/19-release-deployment.md)|
|20|[20 上游参考、未决项与 ADR](docs/20-references.md)|

## 附件
- `schemas/`：6 个 Draft 2020-12 JSON Schema（应用、扩展、期望状态、锁、访问、数据策略）。
- `reference/`：Manifest、配置、策略及空锁样例；开发 SQLite、测试/生产 MySQL/PostgreSQL 共 5 个完整配置；最小 Pactor 页面及 TypeScript 契约草案。
- `tools/scaffold.py`：可运行的目录生成器；`scaffolds/README.md` 使用说明。

## 建设起点
先读 01/02/03；按 18 的 G0 验证上游版本和接口，再实施 G1-G7。使用 17 的双端 CRM 示例做贯穿验收，16 定义正式 CLI。不要在没有框架实现时把样例代码当成可运行产品。MikroORM 为首选待验证，不同时实现 Kysely；生产完整插件默认受控部署激活；Pactor Module 具体版本格式必须复用上游，不另发明。实际工程的依赖锁、完整 CLI、ORM/权限/插件运行实现属于研发交付，不在本设计包中。
