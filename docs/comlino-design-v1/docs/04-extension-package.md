# 04 扩展工程、发布包与 Manifest

## 交付模型
业务产品独立 Git 仓库开发，可被多个不同应用安装；完整扩展由 Cordis 服务端组件 + 一个或多个原生 Pactor Modules + 迁移、语言、配置资源构成。只提供后端、只提供 UI、集成连接器、基础设施 provider 亦使用同一交付规范。大型平台可 Monorepo，简单扩展单 package，不设置强制多层目录。

```text
agent-builder/
  packages/server/src/{agent,workflow,resource,testing,release,admin,portal}/
  packages/server/src/{contributions.ts,component.ts,index.ts}
  packages/server/migrations/{sqlite,mysql,postgresql}/
  packages/module-builder/{yaml,src,package.json}
  packages/module-management/{yaml,src,package.json}
  packages/contracts/        # 仅大型平台需要
  examples/standalone/ tests/ config/
  extension.yaml package.json pnpm-lock.yaml README.md CHANGELOG.md
```

小型 `modules/customer` 直接包含 `src/`, `module/`, `migrations/`, `config/`, `extension.yaml`。大型或多 realm 领域可按包拆分：

```text
packages/customer-core/      # entity / DB / domain service / migrations
packages/customer-portal/    # portal endpoint / pages / client，依赖 core
packages/customer-admin/     # admin endpoint / pages / client，依赖 core
```

core 是独立 extension，portal/admin 声明 `dependencies.extensions` 指向 core；三包分别
发布、分别安装，portal/admin 不互相依赖。领域内部先按业务域划分，再在域内放
entity/model/request/repository/service/mapper。endpoint 是 realm 适配层，必须按 target
分包，不能复用。

本地开发扩展和外部扩展使用相同规范，构建时统一形成发布包。依赖只通过公开 API、Service key、事件契约；不跨领域表 JOIN 或 FK，不引用 builder 工程私有目录。Agent Builder 仅依赖发布态 capability 查询/调用契约；用户生成代码不获得框架插件信任。

## 发布产物
```text
extension/                    # ZIP/TGZ 根目录，或 npm 包根
  extension.yaml
  package.json
  dist/{contributions.js,component.js,admin/component.js,portal/component.js}
  modules/                    # 已构建或独立 package 引用的 Pactor Module Packs
  migrations/{sqlite,mysql,postgresql}/
  config/{schema.json,defaults.yaml}
  resources/i18n/
  integrity.json              # 每个文件 SHA-256，排除自身与签名文件
  signature.json              # 可选签名，签 canonical integrity manifest
  README.md CHANGELOG.md
```
所有路径相对包根，不允许逃逸或符号链接；归档只包含预编译 JS、资源、迁移及生产依赖声明，不含本地凭据、开发数据库或源码构建缓存。`package.json` 管理 JS dependencies/peerDependencies，框架核心及 Cordis/React/Pactor 作为受控 peer，禁止携带私有重复运行时。构建产物版本与 Manifest 一致。npm 安装须解析为同一标准目录。离线部署可以由 CI 打包已锁定的 production node_modules（按 OS/arch），不强制所有 ZIP 自带依赖。

## Manifest 规范
权威结构见 `schemas/extension.schema.json`，样例 `reference/extension.yaml`。schemaVersion 管格式版本，id 为稳定反向域名，version 为 SemVer；targets 为 admin/portal/standalone，shared component 每目标装配一次；frontend.modules 使用 Pactor 原有模块标识及 npm package 或相对路径引用，禁止发明第二套 Pactor DSL。contributions 指向已编译纯声明收集入口；components 为运行阶段入口。migration namespace 唯一，不跨插件修改表。

|字段|约束与语义|
|---|---|
|compatibility|框架、Cordis、Pactor 版本范围；databases 声明实际支持的三种或子集，官方公共扩展要求三种|
|dependencies.extensions|必需扩展 SemVer 范围，禁止环，缺失/冲突时不激活|
|dependencies.optionalExtensions|可选扩展，不满足则功能降级；不得默默提升为必需|
|backend|contributions + shared/admin/portal/standalone 入口；只有 UI 的扩展可无 backend|
|frontend.modules|每个 module ID 唯一，每目标按配置装配；package/path 二选一|
|persistence|表前缀、迁移目录、支持的数据库类型由 compatibility 约束|
|configuration|扩展配置 JSON Schema 和默认值，Secret 引用而非明文|
|lifecycle|v1 固定 restart；preserveData 必须 true|

JSON Schema 校验形状，不代替语义验证：SemVer parser、文件存在、路径 realpath 安全、target 一致、资源冲突、锁定依赖、数据库能力与签名必须额外检查。manifest 本身不得包含可执行字符串或远程 JS 地址。

## 组合示例
企业 AI 工作台安装 knowledge、capability-builder、agent-builder、reporting；知识库可为完整本地组件或连接独立知识服务的 adapter，两种部署由应用选择。知识库、报表、用户运营、本体、能力、Agent Builder 都复用同一角色/数据范围/菜单/审计。跨进程调用用服务身份 + 显式委派 scope，不能将浏览器身份头直接转发为可信凭据。插件特有的数据引擎独立服务不等于框架新增第二个业务数据库。
