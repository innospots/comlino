# Workspace 示例

使用 `profile: 'single'`：固定一个 Tenant，启用 workspace，但关闭 project。
首个注册用户自动成为固定 Tenant owner。

```bash
cp .env.example .env
pnpm --filter @comlino/example-workspace-portal dev
# http://127.0.0.1:8094/docs
```

流程：

```text
POST /api/auth/register    -> 首个用户自动创建/加入固定 Tenant
POST /api/auth/login
x-comlino-tenant: <固定 tenant id>
POST /api/workspaces       -> 创建 workspace
GET  /api/workspaces
```

`/api/workspaces/:id/projects` 未注册（project 能力关闭）。
