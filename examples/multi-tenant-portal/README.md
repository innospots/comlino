# 多租户 Portal 示例

使用 `profile: 'saas'`：启用多租户、workspace、project 和 TenantProfile。

```bash
cp .env.example .env
pnpm --filter @comlino/example-multi-tenant-portal dev
# http://127.0.0.1:8093/docs
```

流程：

```text
POST /api/auth/register
POST /api/auth/login
POST /api/tenants                         -> 创建租户
GET  /api/tenants                         -> 查看可访问租户
x-comlino-tenant: <tenantId>              -> 选择租户
POST /api/workspaces                      -> 创建 workspace
POST /api/workspaces/:id/projects         -> 创建 project
```

每个用户可以在多个 tenant 中拥有不同角色；所有 tenant/workspace/project 请求都由
IAM 重新校验 membership、scope 和绑定。
