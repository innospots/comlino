# 05 扩展安装、配置、激活、升级与卸载

## 状态分离
安装状态按 extensionId + version + digest：ACQUIRED → VERIFIED → INSTALLED → REMOVED，校验失败 REJECTED。部署激活状态按 applicationId + realm + deploymentRevision + instanceId：DISABLED / PENDING / STARTING / ACTIVE / DRAINING / FAILED。租户可用性是业务 feature policy，不是安装状态，也不为每个租户创建插件实例。期望配置、已安装产物和实际运行状态分别记录，不使用同一字段覆盖。

```mermaid
stateDiagram-v2
  [*] --> Acquired
  Acquired --> Verified
  Acquired --> Rejected
  Verified --> Installed
  Installed --> Removed
```
```mermaid
stateDiagram-v2
  [*] --> Disabled
  Disabled --> Pending
  Pending --> Starting
  Starting --> Active
  Starting --> Failed
  Active --> Draining
  Draining --> Disabled
  Draining --> Failed
  Failed --> Pending
```

## 安装来源统一
|来源|流程|
|---|---|
|ZIP/TGZ|临时目录安全解包 → 校验签名/摘要 → 标准包|
|Git|检出指定 ref，解析到不可变 commit；隔离 CI/构建环境执行 frozen-lockfile 构建 → 标准包；生产不得直接运行 git install scripts|
|npm|解析精确版本及 registry integrity，下载到 staging，默认禁止 lifecycle scripts；审查后构建/打包|
|local workspace|仅开发 link，显式声明；生产必须 pack 成不可变产物|

安装操作要求应用维护者权限，不向普通 Portal 用户开放。Git URL 仅允许配置的 HTTPS/SSH hosts，禁止任意本地路径/协议及 SSRF；凭据来自 Secret Provider，不写锁文件或日志。解包限制文件数、尺寸、压缩比、嵌套；拒绝绝对路径、`..`、符号/硬链接及特殊文件。校验所有文件摘要（排除签名自身）；签名信任根必须在应用外部配置，包内 hash 不能证明发布者身份。未签名包可仅在受控开发策略允许。审核依赖漏洞和许可，生成 SBOM，脚本白名单只在构建沙箱运行。可信代码 import 前完成这些检查。

## 解析及存储
`extensions/<id>/<version>/<sha256>/` 不可变版本目录；临时 staging 与最终目录同文件系统，原子 rename。`config/extensions.yaml` 是期望状态，`extensions.lock.yaml` 是锁定图和 source/commit/digest，lock 更新原子写入并由部署版本绑定。实际运行状态由实例上报，不以数据库标记替代文件或进程状态。解析器按必需依赖拓扑排序，检测环、缺失、版本冲突，第一版每个应用每个扩展只允许一个版本，共用库的同一表所有者两端必须兼容。可选依赖失败必须显式报告降级。禁止隐式覆盖基础 provider。

|数据|事实来源|
|---|---|
|发布产物/完整性|文件/制品仓库 + digest|
|期望版本与 targets|extensions.yaml|
|已解析图|extensions.lock.yaml|
|运行状态|cm_extension_activation 或健康报告|
|迁移完成|cm_extension_migration|
|安装/升级操作|cm_extension_operation + Audit|

生产变更由 CI/CD 或独立受控部署工具执行；可选 Admin 扩展页面默认只读/提交部署计划，不让 HTTP 请求直接执行 git/npm/解包/重启。CLI 可在受控本地环境执行。多个部署控制器必须用部署锁和 operationId 幂等；状态记录先于外部副作用，重启后按实际制品/迁移/部署状态 reconcile。

## 激活算法
1. `plan` 比较期望、当前 lock、已安装版本和数据库；输出新增、删除、依赖、迁移、客户端重构、影响 targets；不修改系统。
2. 审批后 prepare：锁定所有依赖与产物、收集实体和资源、检查 route/table/resource/page/status code 冲突及配置；不启动服务。
3. 构建新应用发布包，包含客户端 Module 注册及服务端资源；DSL-only 不需要重建浏览器 JS，但仍生成新的部署快照。
4. 备份并执行一次共库迁移；校验数据库兼容范围，迁移失败停止发布。
5. drain 老实例（停止新请求、停止任务，等待有界时间），装配新实例，readiness 检查；失败不切流。
6. 成功后记录实际版本、更新资源目录、清理失效权限缓存；旧产物保留到回退窗口结束。

```mermaid
sequenceDiagram
  participant O as Operator/CI
  participant E as Extension manager
  participant B as Build
  participant M as Migration runner
  participant R as Application runtime
  O->>E: plan and approve
  E->>E: Verify artifact and dependency graph
  E->>B: Assemble locked targets
  B-->>E: Immutable distributions
  E->>M: Migrate once under lock
  M-->>E: schema compatible
  E->>R: drain and deploy
  R-->>E: readiness + revision
  E-->>O: activation result and audit
```

## 停用、升级、恢复
停用先检查反向依赖，默认拒绝有活跃必需依赖的操作；可显式 cascade 逆拓扑停用并预览。已登记资源标 inactive，原角色授权保留但不生效；重新启用不自动扩大授权，安全策略可要求管理员复核。页面/菜单/任务/订阅/cache 清理，连接由 provider 关闭。卸载要求已停用且不被任何 target 使用，删除制品不删表/配置/审计，独立高权限 purge 才能清理业务数据，需备份、范围确认、引用检查。升级新版本并存，旧代码回退仅当 schema 向后兼容；MySQL DDL 隐式提交等不可恢复状态必须标 DIRTY 并人工修复，不盲目重试。使用 expand-contract，先增兼容字段、双读写或回填，确认旧节点下线后再删字段。迁移不可假定事务性。

## 必须测试
恶意 ZIP、签名失败、Git ref 漂移、依赖环、重复 ID、缺失资源、安装中断、并行安装、启动失败、部分节点激活、迁移失败、停用依赖冲突、资源缓存撤销、重新启用不扩权、卸载保留数据、进程关闭无残留任务。生产首版不支持任意在线代码热装或热卸载。
