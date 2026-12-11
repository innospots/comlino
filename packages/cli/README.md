# @comlino/cli

`@comlino/cli` 提供 `comlino` 命令，统一处理：

- 应用脚手架
- 扩展和领域代码生成
- 项目检查与环境诊断
- 数据库迁移编排
- 扩展安装、打包、启停和部署计划
- 开发启动、构建骨架和测试

CLI 只编排已有能力，不另建运行时内核。

---

## 1. 使用方式

### 1.1 安装后使用

```bash
pnpm add -D @comlino/cli
pnpm exec comlino --help
```

### 1.2 直接生成应用

```bash
pnpm dlx @comlino/cli create my-app --preset admin-portal
cd my-app
pnpm install
```

### 1.3 本地开发 CLI

```bash
pnpm build
node packages/cli/bin/comlino.js --help
```

---

## 2. 全局参数

所有命令都支持：

| 参数 | 默认 | 说明 |
|---|---|---|
| `--root <dir>` | 自动查找 | 应用/工作区根目录；不传时从当前目录向上找 `package.json` 或 `pnpm-workspace.yaml` |
| `--json` | `false` | stdout 只输出 JSON；诊断文本走 stderr |
| `--profile <profile>` | `dev` | 配置 profile：`dev` / `test` / `prod` / `unit` |
| `--help` | - | 显示帮助 |
| `--version` | - | 显示 CLI 版本 |

示例：

```bash
comlino --root ./examples/admin --profile dev check
comlino --json extension list
comlino --help
```

> `--json` 只保证 stdout 是机器可读内容；错误信息仍从 stderr 输出。

---

## 3. 命令速查

| 命令 | 用途 |
|---|---|
| `create <name>` | 从 preset 创建应用工程 |
| `generate extension <name>` | 生成扩展 |
| `generate domain <name>` | 生成领域代码骨架 |
| `dev` | 开发模式启动已有 app |
| `check` | 检查配置、DSL、扩展、资源 |
| `doctor` | 诊断环境、密钥、配置、制品 |
| `test` | 运行项目测试 |
| `build` | 构建 server 与 Vite client，写入模块指纹 |
| `release` | 构建并打包 per-realm tgz + SHA-256 |
| `start` | 启动已构建 server |
| `db status/plan/migrate/generate/seed` | 数据库迁移编排 |
| `extension ...` | 扩展生命周期 |

---

## 4. create

```bash
comlino create <name> [--preset <preset>] [--dir <dir>]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `<name>` | 必填 | 应用名，也用于生成默认目录和 appId |
| `--preset` | `minimal` | `minimal` / `service` / `console` / `portal` / `admin-portal` |
| `--dir` | `./<name>` | 目标目录；已存在且非空会拒绝 |

### preset

| preset | 生成内容 |
|---|---|
| `minimal` | 最小 Portal 结构，Hello 组件；不生成 Web/数据库配置 |
| `service` | 只生成服务端 Hello 骨架，无 Portal preset、Web 或数据库配置 |
| `console` | Portal + Console preset |
| `portal` | Portal preset |
| `admin-portal` | Admin + Portal 双端，Admin 8081，Portal 8082 |

### 生成目录

```text
my-app/
  package.json
  pnpm-workspace.yaml
  .env.example
  .gitignore
  config/
    extensions.yaml
    extensions.lock.yaml
  apps/
    admin/               # admin-portal 才生成
      package.json
      config/application.<profile>.yaml
      config/application.prod.yaml
      src/server/app.ts
      src/server/main.ts
      src/server/dev.ts
      src/server/yaml/{pages,layouts,sitemap.yaml}
      src/web/{main.tsx,App.tsx,http-adapter.ts,env.d.ts}
      vite.config.ts
      tsconfig.json
      tsconfig.server.json
      index.html
      public/
    portal/
      ...
  modules/
```

生成入口分为：

- `src/server/app.ts`：加载配置、扩展部署、包资源目录和 realm preset；
- `src/server/main.ts`：生产启动，`serveClient: true`；
- `src/server/dev.ts`：开发启动，Vite middleware 与 API 共用端口；
- `src/web/App.tsx`：`SitemapApp` + `virtual:comlino-modules`；
- `vite.config.ts`：`comlinoModules()` 构建期静态导入已启用模块。

`createSchema` 仅在 dev 开启；生产使用 `comlino db migrate` 或独立 migration job。

---

## 5. generate

### 5.1 extension

```bash
comlino generate extension <name> [--type backend|ui|fullstack] [--dir <dir>]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `<name>` | 必填 | 扩展名；不含点时会生成 `example.<name>` |
| `--type` | `fullstack` | `backend` / `ui` / `fullstack` |
| `--dir` | `modules/<last>` | 输出目录 |

生成内容：

- `extension.yaml`
- `package.json`
- `tsconfig.json`
- `src/contributions.ts`
- `src/component.ts`
- `migrations/{sqlite,mysql,postgresql}/`
- `config/{schema.json,defaults.yaml}`
- `resource-catalog.yaml`（非 ui；`catalogId` + 领域/功能对象/资源名称）
- `module/pactor.module.json`、`module/yaml/sitemap.yaml`、`module/yaml/pages/`（非 backend）
- 可验证的 `dist/` 占位文件

生成的页面使用 `PageHeader`，一级页面不加面包屑；表格操作使用文字链接，操作列靠右并
居中表头/内容。扩展默认 target 为 `portal`。

### 5.2 domain

```bash
comlino generate domain <name> [--extension <dir>] [--scope tenant|workspace|project|system]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `<name>` | 必填 | 领域名，会转成 snake_case |
| `--extension` | 当前 root | 扩展目录 |
| `--scope` | `tenant` | 生成实体基类：tenant/workspace/project/system |

生成：

```text
src/<name>/
  <name>.entity.ts
  <name>.repository.ts
  <name>.contract.ts
  index.ts
```

只生成骨架，不修改 manifest 或数据库迁移。

---

## 6. dev

```bash
comlino dev [--target admin|portal|all]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--target` | `all` | 启动哪些 app |

行为：

- 优先查找 `apps/<target>/src/server/dev.ts`，不存在时回退 `main.ts`；
- 在 app 目录用 `pnpm exec tsx` 启动；
- 传入 `COMLINO_PROFILE`；
- 生成应用的 `dev.ts` 将 Vite middleware 与 API 挂到同一端口；
- 不执行数据库迁移；
- `all` 会同时启动存在的 admin/portal 入口。

---

## 7. check

```bash
comlino check
```

检查：

- 配置加载与 profile；
- Web YAML 页面/sitemap；
- `modules/` 下扩展 manifest；
- 扩展资源、路径和版本；
- 配置/DSL/结构错误。

发现错误时设置退出码 4。

---

## 8. doctor

```bash
comlino doctor
```

检查：

- Node 版本 >= 22；
- `pnpm-workspace.yaml` 是否存在；
- `COMLINO_MASTER_KEY` 是否为 base64 32 字节；
- Admin/Portal 配置能否加载；
- 已安装扩展制品完整性。

失败时设置退出码 4。

---

## 9. test

```bash
comlino test [--driver sqlite|mysql|postgresql]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--driver` | `sqlite` | 设置 `COMLINO_TEST_DRIVER` |

CLI 实际执行：

```bash
npx vitest run
```

驱动环境变量由项目测试读取；CLI 不自动启动 MySQL/PostgreSQL。

---

## 10. build

```bash
comlino build [--target admin|portal|all]
```

行为：

- 对存在的 `apps/<target>` 执行 `vite build`（有 `vite.config.ts` 时）；
- 执行 `tsc -p tsconfig.server.json`，输出 `dist/server`；
- 校验 `dist/web/index.html`、`dist/web/comlino-modules.json`、`dist/server/main.js`；
- 写入 `dist/BUILD-INFO.json`。

### 10.1 release

```bash
comlino release [--target admin|portal|all]
```

先执行 build，然后为每个 realm 打包：

- app `dist`、config、壳层 YAML、public；
- 根配置与扩展制品；
- `release.json`；
- `release/` 下的 `.tgz` 与 `.sha256`。

当前 release **不内置 SBOM、签名或 vendored runtime node_modules**；生产应将 release 交给独立制品/签名流水线。

---

## 11. start

```bash
comlino start [--target admin|portal|standalone]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--target` | `portal` | 要启动的构建产物 |

期望入口：

```text
apps/<target>/dist/server/main.js
```

不存在时退出码 2。CLI 只负责启动，不负责构建。

---

## 12. db

```bash
comlino db status
comlino db plan
comlino db migrate
comlino db generate <name> [--dialect sqlite|mysql|postgresql]
comlino db seed
```

### 12.1 status

显示：

- 当前配置驱动；
- 已安装扩展的迁移状态。

### 12.2 plan

列出已安装扩展及其声明的迁移目录。

### 12.3 migrate

CLI 会：

1. 读取 Portal/Admin 配置；
2. 确保 `cm_extension_migration` 存在；
3. 首次执行时：空库创建共享 schema；已有框架表则直接 adopt，不重建；
4. 记录 `comlino.framework:001_console_schema` baseline；已记录时不再重复 `createSchema`；
5. 收集已安装扩展迁移并通过 `ExtensionMigrationCoordinator` 执行；
6. 失败时退出码 5。

生产迁移仍应由受控 migration owner 执行，并先备份。

### 12.4 generate

```bash
comlino db generate add-customer-index --extension modules/customer --dialect postgresql
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--extension <dir>` | 当前目录 | 扩展目录 |
| `--dialect` | `sqlite` | `sqlite` / `mysql` / `postgresql` |

生成：

```text
migrations/postgresql/<timestamp>_add-customer-index.sql
```

从当前 ORM schema diff 生成迁移草稿（不生成 drop table 语句）；必须人工 review，并在三方言 CI 中验证。`--dialect` 必须与当前配置驱动一致。

### 12.5 seed

执行以下目录中的 `.sql` 文件（按文件名排序）：

```text
<root>/database/seed/<driver>/
<apps/realm>/database/seed/<driver>/
```

没有文件时返回 `seeded: 0`。CLI 按文件顺序逐条执行 SQL；seed 文件必须幂等，需要事务时在文件中显式 `BEGIN`/`COMMIT`。

---

## 13. extension

```bash
comlino extension <command>
```

### 13.1 install

```bash
comlino extension install <source>
```

`<source>` 可以是：

- 本地目录；
- ZIP/TGZ；
- Git：`git+https://host/repo.git#ref`、`git@host:repo.git#ref`，需要 `--git-host` 允许 hosts；
- npm spec：`package`、`@scope/package@version`，使用 `npm pack --ignore-scripts`。

Git 必须固定到 ref/commit；npm spec 必须精确或满足 registry 规则。安装只写不可变制品，不 enable、不激活。
`--format` 仍可传入，但当前实现按 source 类型自动识别。
`prod` profile 默认拒绝未签名制品；开发 profile 允许本地未签名扩展。

### 13.2 validate

```bash
comlino extension validate <path>
```

验证 manifest、文件、配置、路径；失败退出码 4。

### 13.3 pack

```bash
comlino extension pack <path> [--format zip|tgz] [--out <file>]
```

| 参数 | 默认 | 说明 |
|---|---|---|
| `--format` | `zip` | `zip` / `tgz` |
| `--out` | `dist/<id>-<version>.<format>` | 输出文件 |

### 13.4 list / inspect

```bash
comlino extension list
comlino extension inspect <id> [--version <version>]
```

`inspect` 显示制品、desired 和 lock 信息。

### 13.5 enable

```bash
comlino extension enable <id> [--version <version>] [--target admin|portal|standalone|all]
```

- 只修改 desired state；
- 默认 target 是 `all`；
- 不安装、不激活。

### 13.6 disable

```bash
comlino extension disable <id> [--target admin|portal|standalone]
```

默认 target 是 `portal`。只修改 desired state。

### 13.7 upgrade

```bash
comlino extension upgrade <id> [--source <source>] [--version <version>]
```

- 带 `--source`：安装新制品并 enable；支持目录、归档、Git 和 npm；
- 不带 source：只切换 desired 版本。

### 13.8 uninstall

```bash
comlino extension uninstall <id> [--version <version>]
```

只删除制品和状态条目，不删除业务数据、表、配置或审计。

### 13.9 plan / apply

```bash
comlino extension plan --out plan.json
comlino extension apply plan.json
```

- `plan` 只读生成部署变更计划；
- `apply` 提交 lock；
- 不执行迁移、不重启、不激活。

### 13.10 link

```bash
comlino extension link <dir>
```

开发期把本地扩展安装并启用；`prod` profile 会拒绝该命令，生产必须使用不可变制品。

---

## 14. 输出与退出码

```text
0  成功
1  未分类运行失败 / 子进程失败
2  输入、目录、配置参数错误
4  验证、安全、检查失败
5  迁移失败
```

`3` 和 `6` 为后续依赖/激活错误保留，当前 CLI 不主动使用。

- `--json`：stdout 输出 JSON；
- 普通模式：输出面向人的文本；
- 错误：stderr；
- 命令失败会设置 `process.exitCode` 或抛出 `CliError`。

---

## 15. 目录与模块

```text
packages/cli/
  bin/comlino.js     node 可执行入口
  src/bin.ts         Commander 命令树
  src/commands.ts    命令实现
  src/index.ts       编程入口
  test/cli.test.ts   脚手架/扩展生命周期测试
```

依赖：

- `@comlino/core`：配置、数据库、应用启动；
- `@comlino/console`：数据库迁移使用的共享实体；
- `@comlino/extensions`：制品、plan/apply；
- `@comlino/web`：DSL 检查；
- `commander` / `yaml` / `cordis`：参数、模板和临时上下文。

生成的应用模板会在应用自己的 `package.json` 中声明实际需要的
`@comlino/portal`、`@comlino/admin`、UI 包和 `@comlino/cli`。

---

## 16. 测试

```bash
pnpm build
pnpm vitest run packages/cli/test
```

覆盖：

- 创建 Portal 应用并生成正确的 applicationId；
- profile 写入与 service skeleton；
- 非空目录拒绝；
- 生成 fullstack 扩展，包括点分隔扩展 ID；
- 生成 domain 骨架（含 tenant/workspace/project/system 基类与 Repository）；
- validate/pack/install/enable；
- plan/apply；
- disable/uninstall；
- desired/lock 文件更新。

---

## 17. 当前边界

1. `dev` 不自动迁移数据库。
2. production `start` 需要先执行 `build`；release 产物默认不内置 runtime `node_modules`。
3. `db migrate` 的 framework baseline 只在首次创建时写入；已有升级迁移仍需补充为版本化框架迁移。
4. `db generate` 只生成当前驱动下的 schema diff 草稿，跨方言需分别生成并 review。
5. `db seed` 执行应用提供的 SQL；CLI 不生成业务 seed 内容。
6. `release` 不内置 SBOM、签名或依赖漏洞扫描。
7. `extension apply` 只写 lock，不迁移、不重启。
8. 扩展安装/启用不激活；激活需要部署和重启。
9. `--json` 会输出机器结果，但 CLI 不保证诊断日志也 JSON 化。
10. `generate` 只生成骨架，不自动修改 manifest、路由或数据库迁移。
