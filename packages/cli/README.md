# @comlino/cli

## 功能

`@comlino/cli` 提供 `comlino` 命令，是工程脚手架、检查、数据库迁移和扩展生命周期的统一入口。
CLI 只编排已有能力，不另建运行时内核。

| 命令 | 说明 |
|---|---|
| `comlino create <name> --preset minimal/service/console/portal/admin-portal` | 生成应用工程、配置、Pactor shell、依赖 |
| `comlino generate extension <name> --type backend/ui/fullstack` | 生成独立扩展或 `modules/` 领域模块 |
| `comlino generate domain <name> --scope tenant/workspace/project/system` | 生成实体/Repository/Service/Endpoint 骨架 |
| `comlino dev --target all` | 启动生成的 app（开发模式） |
| `comlino check` | 检查配置、扩展 manifest、DSL、资源 |
| `comlino doctor` | 环境/密钥/配置/制品完整性诊断 |
| `comlino db status/plan/migrate/generate/seed` | 数据库迁移编排 |
| `comlino extension install/validate/pack/list/inspect/enable/disable/upgrade/uninstall/plan/apply/link` | 扩展生命周期 |
| `comlino build --target all` | 生成部署产物骨架 |
| `comlino start --target portal` | 启动已构建 server |
| `comlino test --driver sqlite/mysql/postgresql` | 运行测试 |

所有命令支持 `--root <dir>`、`--json`、`--help`、`--profile dev|test|prod|unit`。
退出码：0 成功，2 输入/配置错误，3 依赖/兼容冲突，4 验证/安全失败，5 迁移失败，
6 激活失败，1 未分类异常。

## 使用

```bash
# 生成应用
pnpm dlx @comlino/cli create my-app --preset admin-portal
cd my-app
pnpm install

# 生成扩展
pnpm exec comlino generate extension customer --type fullstack

# 检查 + 打包 + 安装
pnpm exec comlino check
pnpm exec comlino extension pack modules/customer --format zip
pnpm exec comlino extension install ./modules/customer/dist/example.customer-0.1.0.zip
pnpm exec comlino extension enable example.customer --target portal
pnpm exec comlino extension plan --out plan.json
pnpm exec comlino extension apply plan.json

# 迁移
pnpm exec comlino db migrate --profile dev
```

`--json` 模式 stdout 只输出机器结果；诊断信息输出到 stderr。

## 生成的项目如何挂载

CLI 不复制框架源码。生成应用的 `apps/<admin|portal>/src/server/main.ts` 只是：

```ts
const preset = createAdminPreset({ applicationId: '...', listen: true })
const app = await bootstrapApplication({
  root,
  target: 'admin',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { entities: preset.entities, createSchema: true }, // dev
    security: { keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' } }
  }
})
```

业务逻辑放在 `modules/` 扩展中，而不是主入口；扩展通过
`@comlino/extensions` 的 `loadDeployment()` 加载（示例应用已演示）。

## 本地开发

```bash
pnpm build
node packages/cli/bin/comlino.js --help
pnpm vitest run packages/cli/test
```

## 测试

覆盖 create、非空目录拒绝、generate extension、validate、pack、install、enable、plan、
apply、disable、uninstall 及 desired/lock 更新。

## 边界

- `build` 当前只生成部署骨架；生产 ESM 编译、Vite client build、SBOM/签名由应用 CI 完成。
- `dev` 不做迁移编排；生成应用在 dev 使用 `createSchema`，生产必须 `db migrate`。
- 生产 `apply` 应由受控部署工具执行，不应通过 HTTP/Admin 页面直接执行。
