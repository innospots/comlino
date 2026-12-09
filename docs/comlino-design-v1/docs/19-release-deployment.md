# 19 多环境、构建部署、发布及版本治理

## 多环境
配置基础文件 + profile overlay + 环境变量白名单，见 reference/config。dev SQLite 同绝对路径；test 选择 mysql/postgresql 并使用隔离数据库；prod MySQL 或 PostgreSQL（同一应用双端选择一致），分账号和独立 auth key。unit SQLite 内存。无需 Java、H2、Next.js server、Nginx、Docker（本地）；测试 CI 可用容器。应用配置 schema 在 merge/expand 后验证，生产禁 debug secrets/默认账户/未批准插件/未锁制品。

## 构建流程
```mermaid
flowchart LR
  A[Source + lock] --> B[Validate contributions / schemas]
  B --> C[Compile server ESM]
  B --> D[Generate Pactor client module imports + Vite build]
  B --> E[Collect YAML / locale / migration / configs]
  C --> F[Immutable app distribution]
  D --> F
  E --> F
  F --> G[Digest / SBOM / signature]
```
发布目录按 realm 独立，示例结构：

```text
<release>/
  apps/<realm>/{dist/server,dist/web,config,src/server/yaml}
  extensions/<id>/<version>/<digest>/
  packages/                 # 运行时需要的框架/业务包 dist
  node_modules/             # 受控生产依赖或 vendored 依赖
  scripts/{service.sh,service.mjs}
  release.json
```

分别产出 `admin-<version>.tgz`、`portal-<version>.tgz`；迁移作为独立产物。生产依赖由
`pnpm deploy` 或等价受控流程产出，确保目标 OS/arch；示例为“解包即可运行”vendored
node_modules，生产镜像可改为独立缓存层。仅 public 静态托管，其他资源通过授权 API。
发布包不含实际数据、私钥、开发文件、未授权模块。`service.sh` 为 POSIX 封装，
`service.mjs` 负责 PID/健康检查；推荐由 systemd/container 做进程监督，Node 进程直接
SIGTERM 优雅关闭。启动初始化只读取发布包内可选 bootstrap 文件，不联网、不迁移、不改 DDL。

## 部署顺序
1. CI frozen install → test 三库/安全 → build → package → digest/sign。
2. 安装制品校验并锁定扩展版本；检查双端 schema 兼容及迁移计划，备份。
3. migration job 单独以 migration owner 执行；必要时 maintenance 停写；非事务 DDL 失败人工恢复。
4. 启动新 Admin/Portal 各自独立发布包，readiness 后切流；滚动更新仅在兼容窗口内。监听不自动联网、不自动升级、不修改 DDL。
5. 校验版本/资源目录/权限缓存/审计；观察指标；按兼容策略回退旧制品，不默认回滚 DB。

## 版本
框架 SemVer；公开 API、extension manifest schema、Pactor 协议、migration format 独立版本。锁定 Cordis/Pactor/ORM/Node 精确版本，内部 package 同步发布，扩展声明兼容范围。重大变更写 ADR 和迁移文档；兼容期内提供弃用提示；锁文件由安装器生成，不手工伪造 integrity。构建来源记录 commit、lock hash、artifact digest、目标平台、构建器版本。禁止浮动 git branch 在生产运行时拉取。

## 运维
健康检查、结构化日志、备份恢复演练、密钥轮换、审计保留、磁盘/连接池/任务指标。Admin 管理页可展示扩展版本/目标状态/依赖/失败原因及部署计划，生产默认不执行代码安装命令；只有受权 CI/维护者执行。外部 TLS 代理可选，配置 trusted proxy 精确地址，应用可自行提供 TLS。业务平台独立服务可以通过安全 API 接入，不强制同部署或同数据库；仅同一个应用内 Admin/Portal 共库约束。
