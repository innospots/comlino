# AGENTS.md

Comlino 是 TypeScript 全栈组合式扩展框架。服务端以 Cordis 为唯一组件运行时，前端使用
Pactor 原生 Modules；业务能力通过扩展装配，不 Fork 框架，也不把业务写进核心。

## 1. 先加载技能与规范

任何设计、开发、检查、脚手架、页面任务开始前，先读
[skills/README.md](skills/README.md)，并用 `skill` 工具加载对应技能：

| 任务 | 技能 |
|---|---|
| 需求设计、契约/数据/权限/页面/扩展方案 | `cml-design` |
| 后端实现：装配、API、认证租户、数据、扩展、安全 | `cml-dev` |
| Pactor 页面、导航、UI 模块、页面授权 | `cml-page` |
| 脚手架、代码生成、CLI 与本地工作流 | `cml-scaffold` |
| 评审、完整性/安全检查、提交前门禁 | `cml-check` |

规范唯一来源（技能正文引用，不在本文件重复定义冲突规则）：

- [跨模块约束](skills/cml-check/references/standards.md)
- [代码与文件规范](skills/cml-check/references/code-standards.md)
- [集成、权限与 OpenAPI](skills/cml-check/references/integration-standards.md)
- [业务状态码](skills/cml-check/references/status-codes.md)
- [测试标准](skills/cml-check/references/testing.md)
- [数据库 Schema 版本管理](skills/cml-check/references/database-schema.md)

涉及鉴权、权限资源、租户/Scope 或页面授权时，额外读取
[Console/IAM](skills/cml-check/references/console.md)、
[Service 协议与端口](skills/cml-check/references/service.md)、
[Web 页面授权](skills/cml-check/references/web.md)。

权威顺序：当前源码与测试 > 上述技能规范 > README/设计文档 > 通用框架惯例。文档与源码
冲突时报告冲突，不臆造 API 或目录结构。

## 2. 功能以插件（扩展）形式交付

- 新业务功能默认做成扩展/插件，通过 `extension.yaml` 装配；不修改应用 `main.ts`，不
  Fork 框架，不把业务域内置进 `base/core/service`。
- 领域按 `<domain>-{core,portal,admin}` 拆分：core 拥有实体、数据库、服务、迁移；
  portal/admin 各自拥有端点、页面、客户端与资源目录，二者不得互相 import。
- 扩展四层职责：Manifest（身份/版本/targets/依赖）、Contribution（纯声明：资源、
  迁移、菜单、消息）、Component（Cordis 运行时，注册 API/服务并负责清理）、Module
  （Pactor 原生前端模块）。
- 生命周期固定为：`validate -> pack -> install -> plan -> apply -> migrate -> restart
  -> loadDeployment({ verifyLock: true })`。
- `plan` 无副作用；`apply` 只写 lock，不迁移、不激活、不重启；不支持在线热装；扩展
  是受信进程内代码，不是沙箱。
- App 只做 realm shell：preset/config/deployment、菜单、登录、Pactor host。业务实体、
  端点、页面、客户端组件放在 `packages/<domain>-*`。
- 扩展 ID、Pactor module ID、frontend module ID 保持一致；资源码、路由 ID、扩展 ID
  是公开契约，重命名必须有兼容性决策。

## 3. 目录与领域边界

业务代码 feature-first，禁止全局 `endpoints/`、`components/`、`pages/` 大桶：

```text
packages/<domain>-core/src/
  <feature>/
    domain/{constant,entity,model,types,request,vo,mapper,status,store}
    repository/ service/ handler/ loader/ manager/
    component.ts
    index.ts                 # 只做 re-export
packages/<domain>-portal|admin/src/
  <feature>/{domain/request,domain/vo,endpoint,mapper}
  client/<feature>/{components,models,styles.css,<feature>.messages.ts}
  client/index.tsx           # 只聚合 feature
  pages/<feature>/*.page.yaml
apps/<realm>/                # 仅 realm shell
```

- `base` 只放纯契约，不依赖 Node/ORM/Cordis/HTTP/React。
- `core` 只放技术基础设施，不含业务域，不 import admin/portal。
- `service` 只做协议适配与端口，不 import console/业务域。
- `console` 拥有共享身份、IAM、租户与公共业务域。
- `extensions` 只负责安装/计划/应用/激活边界；`cli` 只做编排，不是第二运行时。
- 领域内按业务能力拆分；`handler/loader/manager` 仅在存在真实用例边界时添加，不做
  机械分层；Service/Repository 按业务能力/聚合拆文件，禁止一个 feature 一个上帝
  Service/Repository（阈值与拆分规则见第 4 节最小模块原则）。

## 4. 命名与实体/接口契约

完整表格见 [code-standards.md](skills/cml-check/references/code-standards.md) 第 2、4 节；
以下是强制速查：

| 元素 | 规则 | 示例 |
|---|---|---|
| 目录 | 单数 kebab-case | `contact/`、`workspace-note/` |
| 文件 | kebab-case，与主导出一致 | `contact.repository.ts` |
| 实体 | `<Feature>Entity` | `ContactEntity` → `contact.entity.ts` |
| 领域模型 | `<Feature>Model` | `ContactModel` |
| 请求 | `<Action><Feature>Request` | `UpdateContactRequest` |
| VO | `<Feature>Vo` / `<Feature>PageVo` | `ContactVo` |
| Repository | `<Capability>Repository`（聚合/能力名，可带 realm 后缀） | `ContactRepository`、`ContactQueryRepository` |
| Service | `<Capability>Service`（能力/聚合名，可带 realm 后缀） | `ContactService`、`PasswordResetService` |
| Handler/Loader | `<Action><Feature>Handler/Loader` | `CreateNoteHandler` |
| Manager | `<Policy><Feature>Manager` | `NoteAccessManager` |
| 状态码 | `<Feature>Codes` | `ContactCodes` |
| 端点函数/文件 | `register<Action><Feature>Endpoint` | `read-contact.endpoint.ts` |
| 聚合器 | `register-<feature>-endpoints.ts` | `register-contact-endpoints.ts` |
| 资源码 | `<extension>.<entity>:<action>` | `example.profile.contact:read` |
| 路由 ID | `<extension>.<feature>.<action>` | `example.profile.portal.contact.read` |

硬性约束：

- **Entity**：位于 `<feature>/domain/entity/`，按数据边界继承最窄基类（`BaseEntity`、
  `AuditableEntity`、`ApplicationScopedEntity`、`TenantEntity`、`WorkspaceEntity`、
  `ProjectEntity` 及可选软删除/乐观锁基类）；声明业务主键（如 `contactId`），
  重写唯一 3 位 `static idPrefix()`；长度用 `FIELD_LENGTH`；只做持久化，不含 HTTP、
  DTO、权限判断或业务流程；租户/审计字段来自可信上下文，不接受请求体覆盖。
- **Model**：`<feature>/domain/model/`，纯不可变、realm-neutral、transport-neutral，
  不含 ORM 装饰器、HTTP 状态或页面字段；Service 返回 Model，不返回 Entity/VO。
- **Request/VO/Mapper**：领域请求与 HTTP JSON Schema 分文件；VO 只放传输安全字段，
  不暴露实体、密码/密钥、内部租户/主体数据；Model → VO 在端点边界用纯函数映射。
- **Repository**：数据域由实体继承关系决定（`TenantEntity` → tenant、`WorkspaceEntity` →
  workspace、`ProjectEntity` → project、其余 → global）；请求级业务使用
  `DatabaseService.repository(entity, VerifiedDataScope, options)` 或
  `globalRepository(entity, options)`，其中 `VerifiedDataScope` 只能由
  `ScopeAccessHandler` 签发并经 `isVerifiedDataScope()` 校验。范围字段由服务端自动填充，
  调用方过滤条件只能 AND，不能绕过；系统/启动服务使用显式边界的
  `BoundaryRepository` 或 `runAsSystem({ reason, actor })`（必须非空原因并写
  `SCOPE_SYSTEM_ACCESS` 审计）。Service/Endpoint 不得直接获取 EntityManager、使用
  `db.em()`/`db.raw` 或在租户数据上使用空作用域 `boundaryRepository`；Repository 实现内部可使用
  `withEntityManager`，但必须强制数据域和行谓词。
- **Service**：拥有领域规则、规范化、默认值、事务与编排；接收
  `AuthorizationContext`，不读 HTTP 请求、不注册路由。
- **Endpoint**：一个文件只注册一个路由，统一走 `ApiRegistry`，禁止裸 Fastify；必须
  显式声明 `id/method/path/access/schema`，新业务路由补 `summary/tags`，需要时补
  `successStatus`；访问租户/空间/项目数据的路由声明 `dataScope: { require: 'tenant' |
  'workspace' | 'project' }`（可加 `workspaceMembership` / `projectMembership`），
  刻意全局的路由声明 `{ require: 'none', reason }`。Handler 顺序为认证 → 数据域解析/
  归属校验（`ScopeAccessHandler`）→ 资源授权 → schema → handler → 字段策略 → 审计。
- **Access**：每个业务 API 必须显式声明 `public / authenticated / resource / service /
  internal`；`authenticated` 只代表已登录，不代表租户或数据权限；页面缺少 `access`
  即私有，显式页面 `authenticated` 未实现；菜单永远不等于授权。
- **文件与模块粒度（最小模块原则）**：一个文件一个主导出、一个实现类，禁止一个文件
  堆多个 Service/Repository/Endpoint/组件实现或无关定义；Service/Repository 按业务
  能力/聚合拆分（禁止一个 feature 一个上帝 Service/Repository）；端点聚合文件只列
  注册清单，端点增多按子资源拆多个 `register-*-endpoints.ts`；不新建
  `utils.ts`/`helpers.ts`/`common.ts` 大杂烩，辅助代码按领域命名放所属 feature，仅
  被 2 个以上 feature 使用时才提升到 `shared/`；新增/改动源码文件遵循
  [code-standards.md §3.1](skills/cml-check/references/code-standards.md#31-minimal-module-granularity)：
  单文件 ≤300 行、单方法 ≤50 行、单类 ≤15 个方法、单文件 1 个实现类、圈复杂度 ≤15、
  嵌套 ≤4、参数 ≤5；存量超限文件触碰时须拆分或至少不得继续增长；不为凑行数制造无意义
  包装。
- **文件**：一个文件一个主导出；类、接口、常量、Mapper 不混放；`index.ts` 只
  re-export；服务端相对导入带 `.js`；TSX 显式 `import React from 'react'`；禁止
  `any`、`as never`、注释掉的代码和魔法字符串。

## 5. 前端开发、工程与打包

### 5.1 所有权与目录

App 只拥有 realm shell：登录、布局、外壳页面、应用级 `sitemap.yaml`、Pactor host 与
Vite 入口。业务页面、客户端组件和模块资源放在 `packages/<domain>-{portal,admin}`。

```text
packages/<domain>-portal|admin/
  extension.yaml              # 扩展身份、target、frontend.modules
  pactor.module.json          # Pactor 模块身份与构建入口
  src/server/                 # 本 realm 的 endpoint/贡献/组件
  src/pages/<feature>/*.page.yaml
  src/pages/sitemap.yaml      # 模块页面路由声明；菜单只在应用 sitemap
  src/client/<feature>/       # components/models/styles/messages
  src/client/index.tsx        # 只聚合 feature 导出
  public/                     # 可选模块静态资源
```

- 纯 YAML 页面包（如 `@comlino/ui-*`）只提供 Pactor 服务端资源，不添加客户端 bundle，
  也不声明不存在的 `./client` 导出。
- 业务页面放扩展包，不放 `apps/`；App 只能通过 `sitemap.yaml` 菜单项引用包页面。
- 前端模块按 feature 组织，禁止全局 `components/`、`pages/` 大桶。

### 5.2 Pactor 模块与页面契约

`pactor.module.json` 是模块构建契约，至少保证：

- `id` 与 `extension.yaml` 的 `frontend.modules[].id`、打包后 `manifest.id` 一致；
- `basePath` 稳定，模块路由与页面路径都挂在该前缀下；
- `yamlRoot`、`sitemap`、`clientEntry`、`publicDir` 指向真实存在的路径；
- 模块 `targets` 与扩展 `targets` 一致；Admin/Portal 模块不得互相引用；
- 页面 ID、路径、资源码是公开契约，修改需要兼容性决策。

页面与数据源规则：

- 页面文件放 `src/pages/<feature>/`，页面 ID 在模块内唯一；打包后命名空间为
  `<manifest.id>:<pageId>`。
- `access` 显式声明 `public` 或 `resource`；缺省即私有/需登录，显式页面
  `authenticated` 未实现。菜单可见性永远不是授权。
- `dataSources` 的 URL 必须对应真实端点；页面授权和后端 API 授权相互独立，必须分别
  验证。不能因为菜单隐藏或页面可打开就推断 API 有权限。
- 菜单只在应用 `sitemap.yaml` 定义；模块或页面包的 `sitemap.yaml` 只声明页面路由，
  其中 `menus` 会被忽略。模块页面要可导航，必须由应用 sitemap 用全局 `pageId` 引用。
- YAML 只留在服务端；不得复制到 `public/`、`dist/web/` 或任何静态目录。
- 编写 `.page.yaml` 前可加载 `pactor-dsl` 技能获取 DSL 语法；Comlino 的装配、授权、
  路由与资源码规则仍以 `cml-page` 和本节为准。

### 5.3 客户端开发要求

- 客户端代码只跑浏览器：不 import Node API、ORM、服务端代码或 `@comlino/*` 后端内部；
  不读取服务端实体或密钥字段。
- `src/client/<feature>/components/` 一个组件一个文件；`models/` 放 props/view 类型；
  `styles.css` 与 `<feature>.messages.ts` 放在 feature 目录内。
- 组件 props 镜像端点 VO，但必须在客户端本地声明，不能直接 import 服务端类型。
- `src/client/index.tsx` 只聚合 feature 导出，导出 Pactor 约定的
  `extensions = { components, actions, messages }`；只注册实际存在的 feature。
- 消息键覆盖所有支持语言；页面 DSL 的 `title` 目前是字面量，不能假定已有 app 级
  title-key 机制。
- TSX 按仓库约定显式 `import React from 'react'`（Pactor 构建可能使用 classic JSX）；
  文件 kebab-case、组件 PascalCase。
- 数据请求优先走页面 `dataSources` 和宿主的 `httpAdapter`；自定义 action/组件请求复用
  同一适配器，保留凭据、CSRF 与错误语义，不直接拼接后端地址。
- 页面和组件提供 loading、empty、error 状态；错误提示不泄露堆栈、SQL、内部 ID 或密钥。
- 共享依赖（React、React DOM、`@pactor-app/*`）通过 peer/宿主去重，不把第二份运行时
  打进模块。

### 5.4 前端工程与 Vite 集成

- 客户端和服务端 TypeScript 分开：client 用 `ESNext` + `bundler` + `react-jsx` +
  `noEmit`；server 用 `NodeNext` + 相对导入 `.js`。不要把服务端 Node 类型混入 client
  tsconfig。
- realm 的 `vite.config.ts` 使用：

  ```ts
  comlinoModules({
    workspaceRoot,
    extensionsFile,
    target: 'admin' // 或 'portal'，必须与扩展 targets 匹配
  })
  ```

- `comlinoModules` 只发现当前 realm 已启用且 target 兼容的模块，生成
  `virtual:comlino-modules`；应用入口用 `mergeModuleExtensions(moduleExtensions)` 合并
  `components/actions/messages`，再传给 `SitemapApp`。
- `SitemapApp` 使用 `/api/sitemap` 与 `/api/pages/:id`；页面加载失败要区分 401/403/404。
- 模块客户端代码只能在构建期静态 import；禁止运行期 `import(url)`、远程 JS、动态模块
  地址。新增/替换模块后必须重建宿主 bundle，不能假设运行中的 bundle 会热更新。
- 开发期 Vite middleware 复用同一 HTTP server，默认只监听 loopback；`/api`、`/health`、
  `/docs`、`/assets`、`/ws` 前缀绕过 middleware。
- 应用配置的 `web.modules` 加载服务端 YAML 资源包；扩展的 `frontend.modules` 才进入
  Vite 模块发现。两者职责不同，不能把纯 YAML 包当成客户端 bundle，也不能只靠
  `web.modules` 让带 client 的模块进入浏览器。
- `web.resourceRoot` 只放页面/布局/fragment，`web.publicRoot` 只放公开静态资源；YAML
  与配置不得落入公开目录。
- 生产期由服务端静态托管 `web.clientRoot`（通常是 `./dist/web`），SPA fallback 到
  `index.html`；模块静态资源只读挂载在 `/modules/<id>/<version>/`。
- 客户端模块缺失、`./client` 声明但无构建产物、manifest ID 不一致都属于构建/启动错误，
  不得静默降级；纯 YAML 模块跳过客户端发现但页面仍需在服务端可加载。

### 5.5 构建与打包方式

必须区分三种产物，不能混用：

| 产物 | 命令 | 用途 |
|---|---|---|
| Pactor 模块构建 | `pactor module build` / `pnpm --filter <module> build:client` | 生成 `dist-module/{manifest.json,dsl,client,assets}` |
| npm 包 | `pnpm pack`，按需使用 `scripts/pack-module.mjs` | 供宿主安装的模块包；解析 `catalog:`/`workspace:`/`link:` |
| 扩展制品 | `comlino extension pack` | 供 `install/plan/apply` 使用的 Comlino 扩展 artifact |

标准顺序（以单个 realm 为例）：

```bash
pnpm --filter <module> build                 # tsc server + pactor module build
pnpm --filter <module> pack                  # 生成消费方可安装的 npm tarball
comlino extension install <tarball> --target portal
comlino extension plan --target portal --out plan.json
comlino extension apply plan.json
pnpm --filter <app> build                    # 重建宿主 bundle + server
```

模块构建与 npm 包：

- `package.json` 的 `files` 必须包含 `dist`、`dist-module`、`extension.yaml`、README 等
  运行所需文件。
- `exports` 至少包含 `./manifest` 和 `./client`；有样式时再导出 `./styles.css`，且指向
  真实存在的构建文件。
- 发布前必须把 `catalog:`、`workspace:`、`link:` 解析成消费方可安装的具体版本，并移除
  只属于 workspace 的 `devDependencies`/`scripts`；发布包中不得残留这些协议。
- 客户端依赖与宿主兼容并去重；`@pactor-app/*`、React 通过 peer 声明，避免重复打包。
- 只做 YAML 的模块不生成 client bundle，也不导出 `./client`。

realm 应用构建：

```bash
vite build                              # -> dist/web
tsc -p tsconfig.server.json             # -> dist/server
```

- 构建后确认 `web.clientRoot` 指向 `dist/web`，且 `index.html`、模块资源、静态文件
  都存在。
- 扩展安装/启用发生变化后，重新执行 `plan -> apply` 并重建宿主；`apply` 仍不迁移、
  不激活、不重启。

发布包：

- 生产部署包每个 realm 独立打包，包含：应用 `dist/server` + `dist/web` + config + shell YAML、
  该 realm 已启用的扩展制品、运行时 `node_modules`、`scripts/service.sh` 与
  `service.mjs`、`release.json`。
- `comlino release` 生成通用 per-realm tgz（dist/config/壳层 YAML/扩展制品/release.json）与
  SHA-256；生产部署包还需由部署流水线补入运行时 `node_modules`、`service.sh|mjs`、
  SBOM 与签名。
- 发布包不包含 TypeScript/Vite/Vitest/React/Pactor UI 等仅构建期依赖，不带 source map。
- 数据迁移是独立任务，不在应用启动、`apply` 或前端构建时执行。
- 参考实现与脚本：`examples/admin-portal/scripts/{pack-module,install-extensions,package-release}.mjs`；
  复用前先核对其 workspace/catalog 假设，不能把示例脚本当成通用模板直接改业务。

### 5.6 前端验证

```bash
pnpm vitest run packages/web/test
pnpm vitest run packages/ui-modules/test
pnpm --filter <module> build
pnpm --filter <app> build
```

- 检查模块 `exports`、包内容、manifest ID、target 过滤和产物路径。
- 同时验证纯 YAML 模块与带 client 的模块：页面加载、菜单可见性、真实组件事件和请求
  payload。
- 用无写权限用户验证页面与 API 的独立拒绝；用匿名用户验证 401 而不是 403/404。
- 浏览器验证统一走 `ego-browser`，见第 9 节。

## 6. 鉴权、权限资源与页面访问

### 6.1 身份域与请求顺序

- Admin 与 Portal 是独立身份域、独立进程、独立 Token 与 Auth Key，共享同一物理库和
  `applicationId`；双方不得互相 import，也不得用对方 Token/HTTP 访问数据。
- Console 拥有共享身份、IAM、租户与权限实现；Service 只定义 `AuthProvider` /
  `AuthorizationPort` 端口，不实现授权规则。
- 每个请求固定顺序：

  ```text
  requestId/traceId
    -> CORS/CSRF
    -> authentication（Principal + 可选 session dataScope）
    -> 数据域解析 / ScopeAccessHandler 归属校验
    -> resource authorization
    -> params/query/body/header schema validation
    -> handler
    -> field policy / Result
    -> audit / access log
  ```

- 每个业务路由必须显式声明 access；缺失或非法声明在启动/注册期失败。禁止
  `skipAuth`、`skipPermission` 之类的旁路开关。
- 浏览器数据域以服务端 session 表为准，`comlino_tenant` / `comlino_workspace` /
  `comlino_project` cookie 只是显示镜像；session 与 cookie 不一致按 session 解析、
  记录 `SCOPE_STALE` 并回写 cookie。URL 查询参数（`?tenantId=` 等）永不参与数据域解析；
  旧 session（`scope_version < 0`）首次按 cookie 回退校验后写回 session。
- `ScopeAccessHandler` 校验租户/成员状态、workspace/project 父子链及可选成员关系，
  并签发带 brand 的 `VerifiedDataScope`（`ScopeAccessHandler` 未配置时声明了非 none
  `dataScope` 的路由拒绝请求）；匿名受保护请求 401、非成员/不属于链路或停用目标返回
  404/403，拒绝事件写审计；归属校验先于资源授权和 handler，失败不产生业务副作用。
- Scope header/query 都不可信；`security.scopeHeaders` 默认 `any` 兼容，设为
  `service-only` 时用户身份忽略 `x-comlino-*` 作用域 header（仅 service/system 可用）。
- 未提供数据域选择时：Portal realm 解析为 `none`（fail closed）；非 Portal realm 保留
  `system` 默认，但业务代码不得把 `system`/`none` 当成租户授权。租户数据必须要求
  tenant/workspace/project `dataScope` 并通过归属校验。
- 认证失败、Scope 非法、数据域归属校验失败、授权失败都必须发生在 schema 校验和 handler
  之前，且不产生数据、会话或审计之外的副作用。
- 响应头返回 `x-comlino-scope-version`；`POST /api/auth/scope` 先经 `ScopeAccessHandler`
  校验，再原子更新 session 数据域与返回 cookie，失败时两者均不变。

### 6.2 Endpoint access 矩阵

| access | 要求 | 结果 |
|---|---|---|
| `public` | 匿名可访问 | 无 Principal 要求，无 `AuthorizationContext` |
| `authenticated` | 有效 Principal | 只证明已登录，不校验资源/租户/数据范围 |
| `resource` | Principal + 资源码 + scope | 签发带内部 brand 的 `AuthorizationContext` |
| `service` | 服务主体 + 资源码 | 用于服务间调用 |
| `internal` | 服务主体 + 网络策略 + 资源码 | 仅内部网络可达 |

- 涉及租户、workspace、project 数据的路由必须使用 `resource` 并声明对应 `dataScope`；
  `authenticated` 不能证明租户成员身份，也不能替代资源授权。公开路由不得声明非 none
  的 `dataScope`，非 GET/HEAD 的 scoped 路由必须是 `resource`。
- `resource` 路由必须重新检查 URL/body 中的 target ID 是否属于已授权数据域；跨租户
  读取或写入返回 404/403，且不得先查询再判断。
- 数据域行过滤不再由 IAM 生成：IAM 只负责资源/绑定/字段策略与 grant 自带规则；实体继承
  决定 tenant/workspace/project/global，`DataRepository` 按 `VerifiedDataScope` 强制过滤
  并自动填充归属字段，全局表用 `globalRepository` 加显式过滤。
- 授权结果、字段策略和 Result 包装在返回 DTO 前完成；禁止直接序列化实体。
- Service/Internal 路由不能暴露给浏览器；Admin 跨租户运营接口使用 system scope 与
  Admin 资源目录（内置 `admin.*`，历史 `operations.*` 仅作 Admin 兼容），并写审计。
- 唯一常见的 `authenticated` 例外是 `GET /api/tenants` 的自有成员关系发现：只能返回
  当前 Principal 自己的 membership；租户详情和任何变更仍必须使用 `resource` + scope。

### 6.3 权限资源码与声明

资源码格式固定为：

```text
<extension>.<entity>:<action>
^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$
```

示例：`example.profile.contact:read`、`example.profile.contact:update`、
`example.profile.admin.preference:list`。

- 全小写、点分命名空间、冒号前是实体/资源、冒号后是动作；动作表达意图
  （`read/list/create/update/delete/manage`），不用页面名或 UI 名称。
- 同一个资源码在端点、页面、bootstrap 中只能有一种含义；Portal 资源不得复用于
  Admin 操作。
- 资源由拥有它的包在 contribution 中声明一次：

  ```ts
  registrar.resources([
    {
      code: CONTACT_READ,
      labelKey: 'example.profile.contact.read',
      scope: 'tenant',
      targets: ['portal']
    }
  ])
  ```

- `scope` 必须与端点 access 的 scope 一致（`system`、`tenant`、`workspace`、
  `project` 等）；`targets` 必须与暴露该资源的 realm 一致。
- 每个 `labelKey` / `descriptionKey` 都要有所有支持语言的文案。
- Core 可以定义共享资源常量；realm 包声明自己暴露哪些资源。Admin 内置资源使用
  Admin 目录，Portal 内置资源使用 Portal 目录。
- 资源码、路由 ID（`<extension>.<feature>.<action>`）、扩展 ID 是公开契约，重命名
  必须评估兼容性并同步更新端点、页面、bootstrap 与测试。
- 资源下线时通过 contribution 同步停用；已有 grant 保留记录但不再匹配，相关授权缓存
  必须失效。

### 6.4 IAM、角色与绑定

- 默认拒绝；显式 DENY 优先于 ALLOW；租户是隔离边界，不新增平行 `grantGroup` 层。
- Portal 的角色、grant、binding 查询与修改必须按请求租户过滤；binding 的 scope 必须
  位于该租户内，否则拒绝。
- Admin 角色是 realm-wide（`tenantId = ''`）；Admin 运营操作必须使用 system scope。
- Portal 系统角色不得通过 API 替换 grant 或停用；Admin bootstrap 角色走 Admin realm
  初始化路径。
- 租户创建必须原子写入 tenant + owner membership + 必需 IAM 初始化；owner 转移在同一
  事务内撤销旧 binding、激活新 binding。
- `TenantProfile` 是元数据，不是 scope，不能用于授权。

Bootstrap 角色/用户：

- 文件为 `config/bootstrap/{roles,users}.yaml`，可选、可重复启动、幂等。
- 角色使用扁平 `resources: [resourceCode, ...]`，不使用 `grants`；旧 `grants` 仅作
  兼容别名。
- Admin 角色是 system scope；Portal 角色是 tenant scope，并应用到 bootstrap 用户的
  租户内。
- `administrator: true` 表示该 realm 的全部资源，不是跨 realm 超级用户。
- 每个角色资源必须由已安装扩展声明；未知资源码必须失败或显式报告。
- 已有用户保留原密码；不得重复创建用户/角色/binding，也不得覆盖密码。生产环境禁止
  提交明文默认密码，使用环境注入凭据。

### 6.5 页面访问权限

页面访问矩阵：

| 需求 | 页面声明 |
|---|---|
| 匿名访问 | `access: { type: public }` |
| 仅登录 | 省略 `access`（默认私有/需登录） |
| 登录 + 资源 | `access: { type: resource, resource: ... }` |

```yaml
access:
  type: resource
  resource: example.profile.contact:read
```

```ts
new WebHostService({
  pageResources: new Map([['crm.customer.list', 'crm.customer:list']])
})
```

- 当前页面 access 只支持 `public` 和 `resource`；显式页面 `authenticated` 未实现。
- 缺少 `access` 即私有；`pageResources` 只能收紧、不能放宽：直接页面授权要求页面自身
  `access.resource` 与 `pageResources` 映射都满足；菜单可见性还叠加 sitemap 条目声明的
  资源。
- 菜单和 sitemap 过滤不是授权。`/api/pages/:id` 必须独立重新授权：匿名访问非 public
  页面返回 401，已登录但无授权返回 403，未知页面返回 404。
- 用户无权打开的页面会从聚合 sitemap 中移除；客户端不能因此推断后端 API 也已拒绝。
- 页面 `dataSources` 调用的每个 API 独立执行认证、资源、scope 和租户校验；页面可打开
  不代表数据源可访问，数据源可访问也不代表页面可见。
- 页面 `access.resource` 必须与对应端点使用同一资源码；页面 id、path、资源码和
  sitemap 条目必须同步维护。
- 业务页面放扩展包的 `src/pages/<feature>/`；App 的 `sitemap.yaml` 必须提供菜单条目，
  页面才可被导航到。隐藏菜单不能替代后端授权。
- 页面内部节点可声明节点级 `access`：`resource`（资源码或数组，全部持有）、
  `requests`（`METHOD url` 经 `ApiRegistry.accessOf` 解析到端点资源，解析不到即拒绝）、
  `fields`（字段白名单，支持逐字段资源，未列字段不下发）、`denied`
  （`hidden`/`disabled`/`readonly`）。
- 节点级裁剪只是展示层，接口和数据层仍会对每个请求独立授权；`access` 是宿主字段，
  不会出现在返回给浏览器的 DSL 中。
- `/api/fragments/:id` 对匿名调用方只返回被 `public` 页面引用的片段；已登录调用方按
  页面节点过滤结果获取。

### 6.6 鉴权与页面验收

- 分别测试 `public`、`authenticated`、`resource`、`service`、`internal` 的成功与拒绝
  路径；401/403/400 时断言 handler 未执行、数据未变化。
- 覆盖跨租户读取和写入、target ID 不属于 scope、binding 越界、Portal 系统角色保护、
  Admin system scope 与审计写入。
- 页面覆盖匿名/public/缺省私有/resource 四种行为，`pageResources` 只能收紧的语义，
  菜单隐藏但直接访问页面，以及 dataSource 单独拒绝。
- cookie 写操作覆盖 CSRF；bearer 请求不依赖 cookie CSRF 校验。
- bootstrap 覆盖重复启动不重复创建、不覆盖密码、未知资源码报告。
- 测试不能只 mock 授权端口；至少有一条真实 IAM/Repository 边界的跨租户拒绝用例。

## 7. 数据、迁移与安全

### 数据与迁移

- 实体变更必须提供 `sqlite/mysql/postgresql` 三方言迁移，并重新生成 DDL；生成的 DDL
  是全新安装制品，已有部署只走迁移。
- 默认 Console/Portal 数据库脚本的版本管理以
  [数据库 Schema 版本管理](skills/cml-check/references/database-schema.md) 为准：
  `schemas/database/latest/` 是 `pnpm schema:generate` 从 ORM 实体生成的全新安装快照
  （含 `manifest.json`），不得手改；`schemas/database/versions/<YYYY-MM-DD>_<NN>-<slug>/`
  是只追加、发布后不可修改的三方言增量升级（固定
  `{sqlite,mysql,postgresql}/upgrade.sql` + 含校验和的 `manifest.json`），
  `versions/index.json` 记录连续 `schemaVersion`（从 1 递增，`from`/`to` 首尾相接）与
  校验和。新库只执行 `latest/`，已有库按 `schemaVersion` 顺序对尚未应用的日期版本各执行
  一次（停服、备份、migration owner），不得把 `latest/` 应用到旧库或把日期版本应用到新库。
- Schema 变更必须同时追加新的日期版本、`manifest.json`，刷新 `versions/index.json`，
  重新生成 `latest/` 并同步 `packages/cli/templates/database/`（含 `manifest.json`），
  更新 `schemas/database/README.md`、CHANGELOG 与引用，并通过 `pnpm schema:test`；
  禁止只改单一方言、手改 `latest/`/CLI 模板/索引，或改写历史版本校验和。破坏性/授权语义
  变更标记 `breaking: true` 并记录升级步骤；升级脚本不得扩大授权或包含密钥/弱默认密码。
- 扩展迁移独立于框架日期版本：业务包在 `migrations/{sqlite,mysql,postgresql}/` 维护共享
  逻辑 ID、checksum 不可变，由独立迁移任务在锁内执行；不要混入
  `schemas/database/versions/`，也不要把框架日期版本放进扩展迁移目录。
- 迁移按 checksum 不可变、独立执行；生产启动不 `createSchema`、不自动迁移；`apply`
  也不执行迁移。
- 软删除、乐观锁、事务边界、回滚与清理行为必须显式设计；多步写入使用事务。
- 禁止跨域物理外键；逻辑引用在 Service 中校验。Repository 不得绕过 scope 与行谓词。
- 生产迁移是独立任务，失败后保留 dirty 状态，修复后重新执行，不静默继续。

### 安全不变量

- 默认拒绝；每个业务 API 显式声明访问策略；页面按 `public` / `resource` / 缺省私有
  语义声明；跨租户 ID 返回 404，不泄露存在性。
- 认证与授权失败必须在执行 handler 前终止，且不产生数据、会话或审计之外的副作用。
- 密码用 Argon2id；Session 只存键控摘要；Secret 用带 AAD 和版本号的
  AES-256-GCM envelope；比较使用常量时间。
- 密钥、Token、密文、SQL、堆栈、文件路径不得进入日志、错误、URL、审计详情或导出。
- 审计按 `eventId` 幂等；HTTP/操作/登录审计与技术日志分离；关键操作审计失败时 fail closed。
- 请求级业务通过实体继承关系选择 `DataRepository`/`globalRepository`，使用
  `ScopeAccessHandler` 签发的 `VerifiedDataScope`；系统/启动服务使用显式边界的
  `BoundaryRepository` 或 `runAsSystem({ reason, actor })`。Service/Endpoint 禁止直接
  获取 EntityManager、使用 `db.em()`/`db.raw` 或在租户数据上用空作用域
  `boundaryRepository`；Repository 实现内部可使用 `withEntityManager`，但必须强制数据域
  与行谓词。禁止直接序列化实体。
- Session 表存当前数据域（`tenant_id`/`workspace_id`/`project_id`/`scope_version`）；
  `scope_version < 0` 标记旧 session 过渡兜底；新增 session 字段必须追加三方言日期版本
  `schemas/database/versions/<YYYY-MM-DD>_<NN>-<slug>/<dialect>/upgrade.sql` 与
  `manifest.json`，刷新 `versions/index.json`，并重新生成 `latest/` 与 CLI DDL 模板
  （参考 `2026-12-15_01-session-scope`）。历史日期版本不可修改。`comlino check` 的
  SCOPE001/002/004/005/006 检查必须通过。

## 8. 验证门禁

先跑最窄测试，再按改动范围跑完整门禁：

```bash
pnpm typecheck
pnpm vitest run packages/<module>/test
pnpm test
pnpm build
pnpm schema:test
pnpm lint:arch
git diff --check
```

- 安全、租户隔离、生命周期、回滚、并发改动必须补负例测试；未授权请求不得执行
  handler 或产生副作用。
- MySQL/PostgreSQL 真实库测试需显式设置环境变量；未运行时报告为 skipped/unverified，
  不得声称已验证。
- 只有实际运行并通过的命令才能写进结论；不得为了通过而放宽测试或跳过断言。
- 公共行为、资源码、页面访问、schema 或测试数量变化时，同步更新 README、技能引用和
  迁移/DDL。

## 9. 浏览器端到端验证

浏览器操作与端到端验证统一使用 `ego-browser` 技能：先用 `skill` 工具加载
`ego-browser`，按技能要求运行 `ego-browser skill` 获取当前用法，再执行。网页打开、
点击、填表、登录、截图、读取页面结构都属于该技能范围；`webfetch` 只用于获取单个
URL 的纯文本。

涉及 realm、登录、页面或权限的改动，浏览器验收至少覆盖：

- 分别启动 Admin 与 Portal，使用隔离测试数据；
- 登录、可见导航、页面加载，以及每个改动功能至少一次真实数据操作；
- 有权限与受限两种主体分别验证后端 API，而不是只看菜单是否隐藏；
- 匿名、跨 realm、跨租户请求，以及写操作 cookie/CSRF；
- 记录实际访问的页面、主体和状态码，并说明跳过的数据库方言。
