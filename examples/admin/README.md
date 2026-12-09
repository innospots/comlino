# Admin 示例

Admin 独立运营身份域示例：Admin 与 Portal 不共享用户、Token、Session 或 Auth Key。
本例包含 Admin 运行壳和一个可安装的 Pactor 页面包。

## 结构

```text
examples/admin/
├── apps/admin/                     # Admin 运行壳
│   ├── config/application.{dev,prod}.yaml
│   ├── config/bootstrap/           # 可选 roles/users
│   ├── src/server/app.ts           # createAdminExampleApp
│   ├── src/server/main.ts          # 启动 / bootstrap / shutdown
│   ├── src/server/yaml/            # shell 页面 + 菜单
│   └── test/app.test.ts
├── packages/demo/                  # 可安装的 Pactor 页面包
│   ├── extension.yaml              # example.admin.demo
│   ├── pactor.module.json
│   └── src/pages/
├── config/extensions.admin.yaml + lock
├── data/ extensions/
├── package.json                    # example 级脚本
└── README.md
```

app 只负责 Admin preset、配置和扩展装配；业务页面在 `packages/demo`。

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-admin` | 同 |
| `server.port` | 8091 | 8091 |
| `database.driver` | sqlite | mysql |
| `security.authKeyRef` | `ADMIN_AUTH_KEY` | 同 |
| `web.modules` | `@comlino/ui-console`、`@comlino/ui-admin` | 同 |

env：

```env
COMLINO_MASTER_KEY=...
ADMIN_AUTH_KEY=...
BOOTSTRAP_ADMIN_USERNAME=admin
BOOTSTRAP_ADMIN_PASSWORD=...
```

## 运行

```bash
cd examples/admin
pnpm setup          # 构建 packages/demo + 安装扩展
pnpm dev            # http://127.0.0.1:8091/docs
pnpm test
pnpm typecheck
```

模块页面：`example.admin.demo:overview`，菜单在
`apps/admin/src/server/yaml/sitemap.yaml` 中引用。

## 启动初始化

`apps/admin/src/server/main.ts` 在启动后调用：

```ts
bootstrapAdmin(app.ctx, { root: appRoot })
```

如果存在 `apps/admin/config/bootstrap/roles.yaml` / `users.yaml`，会幂等初始化角色、
用户和 system-scope 绑定；没有文件则跳过。环境变量 bootstrap 继续保留。

## 主要接口

```text
GET  /api/operations/tenants
GET  /api/operations/tenants/:id
POST /api/operations/tenants/:id/disable
GET  /api/operations/users
GET  /api/operations/audit
```
