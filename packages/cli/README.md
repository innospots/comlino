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
| `build` | 生成部署目录骨架 |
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
      src/server/main.ts
      src/server/yaml/pages/
      src/server/yaml/sitemap.yaml
      src/web/main.ts
      index.html
      public/
    portal/
      ...
  modules/
```

生成的应用入口使用：

```ts
const preset = createPortalPreset({ applicationId: '...', listen: true })
const production = process.env.NODE_ENV === 'production' || process.env.COMLINO_PROFILE === 'prod'
const app = await bootstrapApplication({
  root,
  target: 'portal',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { createSchema: !production, entities: preset.entities },
    security: { /* ... */ }
  }
})
```

生成入口按 `NODE_ENV`/`COMLINO_PROFILE=prod` 关闭自动建表；生产必须使用迁移任务。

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

- 查找 `apps/<target>/src/server/main.ts`；
- 使用 `tsx` 启动（生成应用已包含 `tsx` devDependency）；
- 传入 `COMLINO_PROFILE`；
- 不执行数据库迁移；
- 不生成代码；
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

当前行为：

- 为存在的 `apps/<target>` 创建 `dist/`；
- 写入 `BUILD-INFO.json`；
- 不执行 ESM 编译、Vite client build、SBOM 或签名。

生产构建仍由应用 CI 完成。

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

当前 CLI 会：

1. 读取 Portal/Admin 配置；
2. 创建当前 Admin + Portal 共享 schema（`createSchema`）；
3. 收集已安装扩展迁移；
4. 通过 `ExtensionMigrationCoordinator` 执行；
5. 失败时退出码 5。

生产迁移应使用受控 migration job/owner 账号，不建议直接使用开发 CLI 的 `createSchema` 行为。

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

只生成占位 SQL；需要手工填写并在 CI 测试。

### 12.5 seed

当前 `db seed` 只是占位命令，输出：

```json
{ "seeded": false, "message": "No seed script generated." }
```

应用应提供自己的 seed 脚本。

---

## 13. extension

```bash
comlino extension <command>
```

### 13.1 install

```bash
comlino extension install <source>
```

`<source>` 可以是目录、ZIP 或 TGZ。安装只写不可变制品，不 enable、不激活。

`--format` 仍可传入，但当前实现按 source 是目录还是文件自动识别。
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

- 带 `--source`：安装新制品并 enable；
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

1. `build` 只生成部署骨架，不执行真实 ESM/Vite 构建。
2. `dev` 不自动迁移数据库。
3. `db migrate` 当前会 `createSchema`，生产应由受控迁移任务替代。
4. `db seed` 是占位命令，不生成业务种子。
5. `start` 需要手工先构建出 `dist/server/main.js`。
6. `extension apply` 只写 lock，不迁移、不重启。
7. 扩展安装/启用不激活；激活需要部署和重启。
8. `--json` 会输出机器结果，但 CLI 不保证诊断日志也 JSON 化。
9. `generate` 只生成骨架，不自动修改 manifest、路由或数据库迁移。
10. 生产扩展 apply 应由部署系统执行，不应通过 HTTP/Admin 页面执行。
