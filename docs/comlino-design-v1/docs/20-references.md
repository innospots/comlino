# 20 上游参考、未决项与 ADR

核对日期：2026-12-03。以下为公开技术参考，Comlino API 与 Schema 是本方案自定义的拟建契约，不等于上游原生 API。

- [Innospots Nexus](https://github.com/innospots/innospots-nexus)：参考 Base/Core/Console 及领域边界、最小依赖原则。已核对仓库 README 与模块列表，不宣称完整源代码审计。
- [Pactor](https://github.com/innospots/pactor)：README 确认 Next starter server/yaml、Runtime bootstrap/pages、`createPactorApplication` 与国际化表达式。Module Pack 具体文件格式与兼容版本需 G0 从 starter/模块源码锁定，不发明替代 schema。
- [Cordis](https://github.com/cordiverse/cordis)、[Releases](https://github.com/cordiverse/cordis/releases)：组件、inject、effect、loader；近期 RC 有 API 变化，必须固定版本，验证异步释放。不能直接以 main 或 latest 作为生产依赖。
- [Fastify Hooks](https://fastify.dev/docs/latest/Reference/Hooks/)、[CORS](https://github.com/fastify/fastify-cors)：使用框架原有 hooks 与 CORS adapter；验证 encapsulation、onRoute、流/异常场景。
- [MikroORM inheritance](https://mikro-orm.io/docs/inheritance-mapping)、[Request Context](https://mikro-orm.io/docs/identity-map)、[Migrations](https://mikro-orm.io/docs/migrations)：用于 G0 实体映射、请求上下文与方言迁移验证。文档可支持能力不代表 Comlino 实测通过。
- [Vite integration](https://vite.dev/guide/ssr)：middleware mode；与 Fastify 共端口及 HMR 尚需实测。
- [SQLite WAL](https://sqlite.org/wal.html)：同主机共享文件、单写者、并发及备份约束。
- [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html)、[Cryptographic Storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)：权限默认拒绝、逐请求控制、标准认证加密。

## 待决技术验证（禁止在未验证前声称完成）
|ADR|待验证事项|通过条件|
|---|---|---|
|ADR-01|Cordis 确切版本及 API|组件注入、贡献发现与 dispose、失败启动、共享 provider 不被误关|
|ADR-02|MikroORM 版本及三库|映射继承、审计填充、scope query、事务、EM fork、迁移、native sqlite|
|ADR-03|Pactor 原生 Module Pack 及协议|原 Next starter fixtures 兼容，安装 module 无需手工改 app；客户端 import build|
|ADR-04|Fastify + Vite 同端口|中间件、HMR upgrade、WS 及 static fallback、安全 hook 覆盖|
|ADR-05|真实生产安全|DB grant、租户隔离、字段策略、密钥轮换与备份、插件安全准入|
|ADR-06|发布方式及许可证|npm scope/name、依赖许可、版本锁、目标平台、可复现部署|

默认决策：首选 MikroORM，若失败只保留一个替代方案；前端客户端 JS 扩展默认重新构建，完整插件默认重启激活；配置/DSL/字典可受控刷新。生产在线安装页面不作为首版强依赖；CLI/CI 管理即可。所有选择是设计基线，具体版本由 G0 记录而非猜测。本文档包未包含完整框架实现，脚手架是研发种子，JSON Schema 仅做配置结构校验，安全/语义规则仍须实现与测试。
