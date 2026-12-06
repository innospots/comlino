# Project 示例

使用 `profile: 'single'` + `capabilities.project = true`：固定 Tenant、workspace 和
project 都启用；project 必须挂在 active workspace 下。

```bash
cp .env.example .env
pnpm --filter @comlino/example-project-portal dev
# http://127.0.0.1:8095/docs
```

流程：

```text
POST /api/auth/register    -> 首个用户自动创建固定 Tenant
POST /api/auth/login
x-comlino-tenant: <固定 tenant id>
POST /api/workspaces       -> 创建 workspace
GET  /api/workspaces
x-comlino-workspace: <workspace id>
POST /api/workspaces/:id/projects
GET  /api/workspaces/:id/projects
```

project capability 需要 workspace；创建 project 时服务端校验 workspace 属于当前 Tenant
且状态为 ACTIVE。
