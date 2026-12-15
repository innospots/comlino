# Extension 包配置：四个文件

一个可安装、可构建的 fullstack 扩展由四份配置共同描述。它们不是重复声明，而是分别服务于
**交付身份、npm/module 解析、Pactor 构建、权限元数据** 四个阶段：

| 文件 | 主要阶段 | 回答的问题 | 不负责 |
|---|---|---|---|
| `extension.yaml` | manifest / install / activate | 这是什么扩展、装到哪个 realm、加载哪些后端入口和前端模块 | 页面 DSL 内容、npm 导出、构建细节 |
| `package.json` | npm / Vite discovery / pack | 包名、版本、可被宿主解析的导出、构建脚本 | 扩展 target、后端入口语义 |
| `pactor.module.json` | `pactor module build` | 模块 id、路由前缀、YAML 根、client 入口、资产目录 | 权限资源、npm 发布内容 |
| `resource-catalog.yaml` | 启动期元数据 / IAM UI | 资源码如何分组、如何本地化展示 | 授权判定、页面可见性 |

四个文件都必须存在。`resource-catalog.yaml` 在前端-only 或没有业务资源的扩展中可以省略，
但只要扩展声明了资源并由角色 UI 展示，就应提供。

## 0. 生成器输出的完整目录

`comlino generate extension <name> --type fullstack` 生成的包同时包含服务端领域切片、
客户端组件和页面：

```text
<extension>/
  extension.yaml
  package.json
  pactor.module.json
  tsconfig.server.json
  tsconfig.client.json
  tsconfig.test.json
  resource-catalog.yaml
  resources/i18n/{zh-CN,en-US}.json      # 服务端消息，contributions 注册
  src/server/
    contributions.ts                 # 启动前声明：资源、消息、迁移
    component.ts                     # 扩展入口：组合各 feature component
    shared/request-authorization.ts
    <feature>/                       # 一个业务特性一个目录
      component.ts                   # feature 自己的服务/端点装配
      <feature>.constants.ts
      index.ts                       # 只 re-export
      domain/model/                  # 领域模型
      domain/request/                # 请求类型 + JSON Schema
      domain/vo/                     # 传输 VO
      mapper/                        # Model -> VO
      service/                       # 领域规则 / 编排
      endpoint/                      # 一个文件一个路由 + 聚合器
  src/client/
    index.tsx                        # extensions = { components, actions, messages }
    <feature>/
      components/                    # 一个组件一个文件
      models/                        # 与端点 VO 对齐的客户端类型
      styles.css
      <feature>.messages.ts
      index.ts                       # 只聚合 feature 导出
  src/pages/
    <feature>s.page.yaml             # PageHeader + 自定义组件 + dataSource
    sitemap.yaml                     # 模块页面路由，菜单仍由应用 sitemap 定义
  test/extension.test.ts
  migrations/{sqlite,mysql,postgresql}/   # backend / fullstack
  config/{schema.json,defaults.yaml}      # backend / fullstack
  dist/server/                            # 构建产物（生成时先放占位文件）
```

放置规则：

| 内容 | 位置 |
|---|---|
| 服务端领域模型、请求、VO | `src/server/<feature>/domain/` |
| Model → VO 转换 | `src/server/<feature>/mapper/` |
| 领域规则、事务、编排 | `src/server/<feature>/service/` |
| 一个 HTTP 路由 | `src/server/<feature>/endpoint/<verb>-<feature>.endpoint.ts` |
| 路由聚合 | `src/server/<feature>/endpoint/register-<feature>-endpoints.ts` |
| Cordis 装配与端点注册 | `src/server/component.ts`（扩展入口）与 `src/server/<feature>/component.ts`（feature 装配） |
| 资源/迁移等启动前声明 | `src/server/contributions.ts` |
| 自定义 React 组件 | `src/client/<feature>/components/` |
| 客户端本地类型 | `src/client/<feature>/models/` |
| 组件文案与样式 | `src/client/<feature>/*.messages.ts`、`styles.css` |
| 页面 DSL | `src/pages/<feature>/*.page.yaml` 或 `src/pages/<feature>s.page.yaml` |
| 模块路由声明 | `src/pages/sitemap.yaml` |
| 应用菜单 | 宿主应用的 `sitemap.yaml`（不是模块内） |

`component.ts` 的边界：

- `src/server/component.ts` 是扩展入口，`extension.yaml.backend.components` 每个 realm
  只指向它一次；它只做组合，不承载具体领域逻辑。
- `src/server/<feature>/component.ts` 是 feature 装配点，负责该 feature 的服务创建和
  端点注册。新增领域时增加新的 feature component，并在扩展入口里组合。
- 不需要独立生命周期/服务的 feature 可以不建 feature component，直接由入口组合 service
  和 endpoint；但只要 feature 需要自己的服务、清理或依赖顺序，就应独立成 component。
- manifest 不支持“每个 feature 一个 component 入口”；入口始终按 realm 选择
  （`admin` / `portal` / `standalone` / `shared`）。

`backend` 类型只生成 `src/server/`；`ui` 类型只生成 `src/client/` + `src/pages/` +
`pactor.module.json`；`fullstack` 同时生成。`comlino generate domain <name>` 也写入
`src/server/<name>/`，与同目录下的 service/endpoint 约定一致。

## 1. `extension.yaml`

### 用途

扩展的交付合同，也是 `install -> plan -> apply -> loadDeployment` 唯一读取的身份来源。
它决定扩展能否安装到某个 target、启动时加载哪个后端组件、前端模块叫什么、依赖哪些扩展。

### 必须支持的配置

```yaml
schemaVersion: '1.0'
id: example.admin.demo          # 稳定反向域名，公开契约
version: 0.1.0                  # 必须与 package.json version 一致
targets: [admin]                # admin / portal / standalone
compatibility:
  comlino: ^0.3.0
  cordis: '>=4.0.0-rc.0'
  pactor: ^1.76.0
  databases: [sqlite, mysql, postgresql]
dependencies:
  extensions: {}                # 必装依赖，精确范围
  optionalExtensions: {}        # 可选依赖
lifecycle:
  activation: restart           # v1 只支持 restart
  preserveData: true            # 卸载保留业务数据
backend:
  contributions: ./dist/server/contributions.js
  components:
    admin: ./dist/server/component.js
frontend:
  modules:
    - id: example.admin.demo
      package: '@comlino/example-admin-demo'
      targets: [admin]
```

关键规则：

- `id`、`version`、`targets`、`compatibility`、`lifecycle` 必填。
- `backend.contributions` 是启动前纯声明入口，不能有 DB、定时器或外部副作用。
- `backend.components` 的 key 是 realm：`admin` / `portal` / `standalone`；key 必须出现在
  `targets` 中。
- `frontend.modules[].id` 必须等于 `extension.yaml.id`。
- `frontend.modules[].package` 必须是 npm 包名，并与 `package.json.name` 完全一致。
- `frontend.modules[].targets` 必须是 `extension.targets` 的子集。
- `package` 与 `path` 二选一：
  - `package`：模块由宿主 `node_modules` 解析，适合需要客户端组件、Vite 静态打包的模块；
  - `path`：模块随扩展制品一起安装，适合 YAML-only 或自包含制品。
- 所有入口路径必须是 `./` 开头的相对路径，不能越出扩展根目录。

### 影响范围

- install / plan / apply / lock / activate；
- 后端组件和 contribution 的加载；
- 前端模块是否进入宿主构建；
- 扩展 id、资源码、页面 id 的命名空间。

### 使用方式

```bash
comlino extension validate <dir>
comlino extension explain <dir>
comlino extension install <artifact> --target admin
comlino extension plan --target admin
comlino extension apply plan.json
```

## 2. `package.json`

### 用途

npm 侧的身份和导出表。宿主应用、Vite 插件和 `pactor module build` 都通过它解析前端模块；
`comlino extension pack` 也把它作为包元数据。

### 必须支持的配置

```json
{
  "name": "@comlino/example-admin-demo",
  "version": "0.1.0",
  "type": "module",
  "files": [
    "dist",
    "dist-module",
    "extension.yaml",
    "README.md",
    "resource-catalog.yaml"
  ],
  "exports": {
    "./manifest": "./dist-module/manifest.json",
    "./client": "./dist-module/client/index.js",
    "./styles.css": "./dist-module/client/index.css"
  },
  "scripts": {
    "build:server": "tsc -p tsconfig.server.json",
    "build:client": "pactor module build",
    "build": "pnpm clean && pnpm build:server && pnpm build:client",
    "pack": "pnpm build && comlino extension pack . --format tgz"
  },
  "peerDependencies": {
    "@comlino/base": "^0.2.0",
    "@comlino/service": "^0.2.0",
    "@pactor-app/ui": "^1.76.0",
    "react": "^19.2.0",
    "react-dom": "^19.2.0"
  }
}
```

关键规则：

- `name` 必须等于 `extension.yaml.frontend.modules[].package`。
- `version` 必须等于 `extension.yaml.version`；`validate` 会检查。
- `exports['./manifest']` 指向 `dist-module/manifest.json`。
- 有客户端组件时必须声明 `exports['./client']`，且文件在构建后存在。
- 有独立样式时必须声明 `exports['./styles.css']`，且文件在构建后存在。
- YAML-only 模块不要声明 `./client`；声明了但没有构建产物会让宿主构建失败。
- `files` 必须包含 `dist-module`、`extension.yaml`、`resource-catalog.yaml`。
- React、Pactor UI、Comlino runtime 通过 `peerDependencies` 去重，不能重复打包进模块。
- 开发期使用 `workspace:*` / `link:` 可以，但发布前要解析成具体版本。

### 影响范围

- 宿主 Vite 的模块发现：只打包 `exports['./client']` 存在且文件已构建的模块；
- 服务端模块解析：`package` 引用通过宿主 `node_modules` 找到包；
- `pactor module build` 的产物路径和样式注入；
- npm / workspace 安装与发布；
- 客户端 bundle 的依赖去重。

### 使用方式

```bash
# 宿主应用必须能解析这个包
pnpm add @comlino/example-admin-demo
pnpm --filter @comlino/example-admin-demo build   # tsc + pactor module build
comlino extension pack ./packages/demo --format tgz
```

## 3. `pactor.module.json`

### 用途

Pactor 模块构建描述符。`pactor module build` 读取它，生成 `dist-module/manifest.json`、
`dsl/`、可选的 `client/` 和 `assets/`。服务端加载页面、客户端发现组件、静态资源挂载都依赖
构建后的 manifest。

### 必须支持的配置

```json
{
  "id": "example.admin.demo",
  "name": "admin-demo",
  "basePath": "/demo",
  "yamlRoot": "src/pages",
  "sitemap": "sitemap.yaml",
  "clientEntry": "src/client/index.tsx",
  "actions": [],
  "publicDir": "public",
  "target": "innospots-web-shell@2",
  "access": { "default": "authenticated" },
  "tailwind": { "enabled": false }
}
```

关键规则：

- `id` 必须等于扩展 id 和 `frontend.modules[].id`。
- `basePath` 必须是**非根**前缀，如 `/demo`；`/` 会被 `pactor module build` 拒绝。
- `yamlRoot` 是页面根目录，通常为 `src/pages`。
- `sitemap` 相对于 `yamlRoot`，例如 `src/pages/sitemap.yaml`。
- `clientEntry` 只在有自定义组件/actions 时声明；声明后必须有 `exports['./client']`。
- `publicDir` 是可选的静态资源目录，构建后挂到 `/modules/<id>/<version>/`。
- `access.default` 是页面缺省访问策略；页面自身仍应显式声明 `access`。
- `target` 必须与宿主 shell 版本匹配。

### 构建产物与影响范围

```text
dist-module/
  manifest.json       # id / basePath / dslRoot / clientEntry / styles
  dsl/sitemap.yaml
  dsl/<pageId>.yaml
  client/index.js     # 可选，named export extensions
  client/index.css    # 可选
  assets/**           # 可选
```

- 页面全局 id：`<module.id>:<page.id>`；
- 路由：`basePath + page.path`；
- 静态资源：`/modules/<module.id>/<module.version>/`；
- client 代码在宿主构建期被静态 import，运行期不能替换；
- 修改 `clientEntry`、`yamlRoot`、`basePath` 或模块选择后必须重建宿主 bundle。

### 使用方式

```bash
pnpm --filter @comlino/example-admin-demo build:client
# 或
cd packages/demo && pactor module build
```

## 4. `resource-catalog.yaml`

### 用途

资源码的展示元数据，供角色授权界面按领域 / 功能对象 / 资源分组展示。它不授予权限，
授权仍由 IAM、endpoint 的 `access` 和页面 `access` 决定。

### 必须支持的配置

```yaml
apiVersion: comlino.resources/v1
kind: ResourceCatalog
metadata:
  catalogId: example.admin.demo      # 必须等于 extension id
  version: 0.1.0                     # 必须等于 extension version
  displayName:
    zh-CN: 演示扩展
    en-US: Demo Extension
domains:
  - key: demo
    displayName:
      zh-CN: 功能演示
      en-US: Feature Demo
    orderIndex: 20
    modules:
      - key: project
        displayName:
          zh-CN: 示例项目
          en-US: Demo projects
        resources:
          - code: example.admin.demo.project:list
            displayName:
              zh-CN: 示例项目列表
              en-US: List demo projects
            group: view
```

关键规则：

- `metadata.catalogId` 必须等于扩展 id，`version` 必须等于扩展版本。
- 每个 `code` 必须已经在扩展的 `registrar.resources(...)` 中声明，且格式为
  `<extension>.<entity>:<action>`。
- 同一个 code 不能重复；同一 code 只能有一种含义。
- `group` 使用 `view` / `operation`；`orderIndex` 控制展示顺序。
- 资源目录是元数据，不是权限声明；role bootstrap 仍引用同样的资源码。
- 启动时校验；未知或重复资源目录条目会失败。

### 影响范围

- 角色授权界面中的资源名称、分组和排序；
- 资源码与 `registrar.resources` 的一致性验证；
- 不影响 API 是否放行，也不影响页面是否能打开。

### 使用方式

```bash
# 资源码先在 contribution 中声明
registrar.resources([...])
# 再提供 catalog 供 UI 展示
comlino check
comlino extension explain <dir>
```

### 4.1 国际化文件位置

国际化分三层，键空间和加载方式不同：

| 层 | 工程位置 | 注册/加载 | 用途 |
|---|---|---|---|
| 扩展服务端消息 | `<extension>/resources/i18n/<locale>.json` | `contributions.ts` 中 `registrar.messages('<extension-id>', './resources/i18n')`，由 `packages/core/src/i18n` 的 `I18nService.loadDirectory()` 加载 | 状态码、业务错误、后端消息、资源 `labelKey` 解析 |
| Pactor 模块客户端消息 | `<extension>/src/client/<feature>/<feature>.messages.ts` | feature `index.ts` 导出，`src/client/index.tsx` 聚合为 `extensions.messages`；宿主 `mergeModuleExtensions` 后传给 `SitemapApp` | 页面 props 的 `${t('key')}`、自定义组件通过 `useOptionalRenderer().context.i18n.t()` 取词 |
| App shell 宿主动态文案 | `apps/<realm>/src/web/i18n/<locale>.ts` 或 `i18n/messages.ts` | 宿主 App 合并 `hostMessages` 与模块 messages，传给 `SitemapApp messages` | 外壳组件、错误/加载文案、外观设置页 |

规则：

- 服务端语言包的文件名就是 locale：`zh-CN.json`、`en-US.json`；JSON 是扁平 key/value。
- 客户端消息按 feature 放，禁止集中到一个全局 `messages.ts`；键名使用 `<extension-id>.<feature>.<key>` 形式。
- 宿主 `messages` 与模块 `messages` 必须覆盖同一个 key 的所有支持语言；支持语言至少包含 `application.defaultLocale` 和 `en-US`。
- 页面 props 使用表达式 `"${t('example.feature.title')}"`；**不要**在客户端普通 props 中直接写作者态 `$i18n` 对象——当前客户端运行时不会把它解析成字符串，会作为对象传给组件。
- `page.title` 和 sitemap/menu `title` 当前是字符串字面量，不参与运行时翻译；需要随语言变化的正文放进页面 props 的 `t()` 表达式或自定义组件。
- 切换 locale 会重建页面运行时；`SitemapApp` 的 `locale`/`messages` 由宿主状态驱动，模块不能自行修改全局 locale。
- 语言偏好使用 `pactor.locale`（与 Pactor UserMenu 一致）；服务端 `defaultLocale` 来自 `application.defaultLocale`。

## 5. Schema 与校验入口

| 文件 | 权威 schema / 校验器 | 位置 | 执行时机 |
|---|---|---|---|
| `extension.yaml` | Draft 2020-12 JSON Schema | `schemas/config/extension.schema.json`；运行时镜像 `packages/extensions/src/manifest/extension.schema.ts` | `comlino extension validate`、`explain`、install/plan、`loadDeployment` |
| `extension.yaml` 语义规则 | 手写语义校验（targets、路径、依赖、生命周期、文件存在性） | `packages/extensions/src/manifest/manifest.ts` | 同上 |
| `package.json` | npm 包元数据；Comlino 额外检查版本、包名、exports | `validatePackageMetadata`（版本）与 `packages/cli/src/extensions/explain.ts`（包名、exports、client 对应关系） | `extension validate`、`extension explain` |
| `pactor.module.json` | Pactor 上游手写配置校验（`ModulePackConfig` / `loadModuleConfig`） | `@pactor-app/module-pack` 的 `dist/index.d.ts` 与构建实现 | `pactor module build`；Comlino `extension explain` 做跨文件检查 |
| `resource-catalog.yaml` | Draft 2020-12 JSON Schema | `schemas/config/resource-declaration.schema.json`；运行时镜像 `packages/extensions/src/manifest/resource-declaration.schema.ts` | `loadDeployment` 启动校验、`extension explain`、`comlino check` |

补充说明：

- JSON Schema 与 TypeScript 内嵌镜像必须保持一致；
  `packages/extensions/test/schemas.test.ts` 会逐字段比较两份定义。
- `resource-catalog.yaml` 的 schema 校验已抽成共享函数
  `packages/extensions/src/manifest/resource-declaration.ts` 的
  `validateResourceDeclaration()`，启动和 CLI 使用同一实现，避免“校验逻辑两套”。
- `pactor.module.json` 没有 Comlino 自有 schema：字段契约属于 Pactor 构建器。
  Comlino 只校验与扩展/包相关的部分（id、basePath、yamlRoot、sitemap、clientEntry、
  exports 对应关系），最终格式以 `pactor module build` 为准。
- `package.json` 没有复制 npm 的完整 JSON Schema；Comlino 只校验自己依赖的字段。
  发布前仍应执行 `npm pack --dry-run` / `pnpm pack` 检查实际包内容。

## 6. 跨文件一致性矩阵

| 约束 | 失败后果 |
|---|---|
| `extension.id == frontend.modules[].id == pactor.module.json.id` | 模块身份错位 |
| `frontend.modules[].package == package.json.name` | 宿主无法解析模块 |
| `extension.version == package.json.version == catalog.metadata.version` | validate 失败 |
| `pactor.module.json.basePath != "/"` | `pactor module build` 拒绝 |
| `yamlRoot` 目录存在，`sitemap` 文件存在 | 页面加载失败 |
| `clientEntry` 存在 ⇔ `exports['./client']` 存在 | 客户端不打包或构建失败 |
| `exports['./styles.css']` 指向真实构建文件 | 样式缺失 / 构建失败 |
| `catalog` 资源码 ⊆ `registrar.resources` | 启动校验失败 |
| `backend.components` key ∈ `targets` | manifest 校验失败 |
| `frontend.modules[].targets` ⊆ `extension.targets` | manifest 校验失败 |

## 7. 常用命令

```bash
# 查看四个文件如何被解析，以及跨文件问题
comlino extension explain examples/admin/packages/demo

# 只校验是否可安装
comlino extension validate examples/admin/packages/demo

# 构建 Pactor 模块（产出 dist-module）
pnpm --filter @comlino/example-admin-demo build:client

# 打包扩展制品
comlino extension pack examples/admin/packages/demo --format tgz

# 宿主应用侧重装并重建
pnpm --filter @comlino/example-admin-app build
```

`extension explain` 的 `checks` 区分 `error` 与 `warning`：

- `error`：不可安装/不可构建，例如 id 不一致、basePath 为 `/`、clientEntry 缺失；
- `warning`：仍可运行但不符合推荐契约，例如 `path` 模块 id 与扩展 id 不同。

## 8. 常见反模式

- `frontend.modules[].id: example.customer-ui`、`path: ./module`：旧模板写法，模块身份与扩展不一致。
- `basePath: "/"`：Pactor 会拒绝；必须使用唯一前缀。
- `pactor.module.json` 放在 `module/yaml/`：构建器和 CLI 都不会按预期读取。
- 声明 `exports['./client']` 但没有 `clientEntry` 或构建产物。
- `package.json.name` 与 `frontend.modules[].package` 不同。
- `catalog` 中有资源码，但 `registrar.resources` 从未声明。
- 用资源目录代替授权判断。
