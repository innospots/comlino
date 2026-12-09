# 16 CLI、工程脚手架与开发者体验

## 命令契约（研发目标，不是已发布命令）
CLI 由 `@comlino/cli` 提供 bin `comlino`；应用 scripts 调用本地 CLI，不要求全局安装。所有命令支持 `--root <dir>`（默认向上找 workspace marker）、`--json`、`--help`；涉及配置用 `--profile dev|test|prod|unit`，涉及部署用 `--target admin|portal|standalone|all`。非交互 CI 不隐式确认破坏性操作。

|命令|输入与行为|输出/验收|
|---|---|---|
|comlino create <name> --preset minimal/service/console/portal/admin-portal|生成应用工程、配置、scripts、Pactor shell（适用时）|不包含框架源码；默认 SQLite|
|comlino generate extension <name> --type backend/ui/fullstack|生成独立扩展或 `modules/` 领域模块|Manifest、component、contribution、测试、Pactor Module 引用|
|comlino generate domain <name> --scope tenant/workspace/project/system|在选中扩展生成实体、Repository、Service、Endpoint、资源和迁移占位|不生成重复公共功能|
|comlino dev --profile dev --target all|校验配置、统一迁移+dev seed，再启动 app；Vite middleware HMR|每个 app 单端口；Ctrl-C 释放两端|
|comlino check|检查依赖方向、manifest、代码、资源、状态码、DSL、schema|报告位置及修复建议|
|comlino test --driver sqlite/mysql/postgresql|领域契约/集成测试，临时 DB|报告及退出码|
|comlino db status / plan / migrate|迁移目录收集、校验、计划、统一执行|迁移锁、checksum、失败状态|
|comlino db generate --extension <id> --dialect <driver>|生成单方言 migration 草稿|开发者 review，三方言同逻辑 ID|
|comlino db seed --profile dev|幂等示例数据|生产禁止示例账户|
|comlino extension install <file/git/npm> --target admin\|portal|取得、校验、存储不可变制品；选择目标 app 的期望状态/锁|不自动激活；Git 固定 commit|
|comlino extension link <dir>|仅本地开发，链接工作区扩展|生产检查拒绝 link|
|comlino extension validate <path>|schema、路径、依赖、资源、摘要检查|无副作用|
|comlino extension pack <path> --format zip/tgz|构建并生成标准制品及摘要|可独立安装|
|comlino extension list / inspect <id>|显示期望/安装/实际状态|版本、target、依赖|
|comlino extension enable/disable <id> --target ...|修改期望配置，检查依赖|不直接热加载，pending plan|
|comlino extension upgrade <id> --source <ref>|获取新版本并计划|保留旧版本|
|comlino extension uninstall <id> --version <version>|检查无激活/依赖后移除制品|默认保留数据|
|comlino extension plan --target admin\|portal|预览版本、迁移、构建与影响；每个 realm 独立锁|不修改状态|
|comlino extension apply --plan <file>|受控部署工具执行已确认的 plan|锁定摘要，迁移一次、激活审计|
|comlino build --target all|生成 immutable distributions、modules、schema catalog|admin/portal 两包及迁移包|
|comlino start --target portal --profile prod|启动已构建 server|不联网、不迁移、不启动单独 web|
|comlino doctor|环境/版本/配置/权限/连接/模块诊断|禁止输出密钥|

退出码：0 成功，2 输入/配置错误，3 依赖/兼容冲突，4 验证/安全失败，5 迁移失败，6 激活失败，1 未分类异常。JSON 模式 stdout 只输出机器结果，诊断 stderr；失败不隐藏状态。`plan` 包含 revision、artifact digest、schema version、targets 和 expiry；apply 重验计划避免 TOCTOU。CLI 对安装源不能直接 shell 拼接，使用参数数组。生产 apply 由部署任务执行，不在 HTTP server 进程执行。

## 目标开发体验
```bash
# 框架 CLI 发布后
pnpm dlx @comlino/cli create enterprise-demo --preset admin-portal
cd enterprise-demo
pnpm install
pnpm dev
# 默认 SQLite，同一文件；8081 admin，8082 portal
pnpm exec comlino generate extension customer --type fullstack
pnpm exec comlino check
pnpm exec comlino extension pack ./modules/customer --format zip
pnpm exec comlino extension install ./dist/extensions/customer.zip
pnpm exec comlino extension enable example.customer --target all
pnpm exec comlino extension plan
# 测试环境使用真实库
pnpm exec comlino test --driver mysql
pnpm exec comlino test --driver postgresql
pnpm exec comlino build --target all
```
本包提供 `tools/scaffold.py` 可立即生成研发用空骨架及配置文件，不依赖尚不存在的 Comlino CLI。它生成的是工程建设模板，而不是已可启动的成品框架。正式 CLI 需按上述契约实现；见 `scaffolds/README.md`。

## 脚手架与模板要求
框架工程、应用工程、业务扩展三种模板；默认只生成必要目录与 README；无虚假实现、无弱默认密码、无明文 secret。

应用工程推荐 `apps/<realm>` + `packages/<domain>-{core,portal,admin}` 的多包领域结构，
但当前 `create/generate` 生成器仍以 `apps/* + modules/*` 单包为中心；`examples/admin-portal`
是新结构的验收工程，模板对齐属于后续 CLI 工作。应用模板可生成可选的
`config/bootstrap/{roles.yaml,users.yaml}` 占位，但不得写入默认弱账号。

模板参数以 schema 校验，名称规范、文件冲突默认拒绝，生成后检查相对路径。应用 preset 仅组合组件，不复制公共逻辑；生成扩展与安装扩展同一 manifest。框架开发与业务开发版本锁定；CLI 发布后生成真实 package.json、lockfile 和 native dependencies；本包模板的未来 @comlino 依赖留待实现阶段填充。CLI 每项功能有 golden file / end-to-end 测试，支持 Windows 路径与 macOS/Linux 本地开发。
