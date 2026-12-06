# 个人 Portal 示例

使用 `profile: 'personal'`：注册用户时自动创建个人 Tenant 和基础 TenantProfile；
不提供租户创建/切换界面或 API。

```bash
cp .env.example .env
# 生成 base64 密钥
pnpm --filter @comlino/example-personal-portal dev
# http://127.0.0.1:8092/docs
```

流程：

```text
POST /api/auth/register   -> 自动创建 PERSONAL tenant + profile
POST /api/auth/login      -> 获取 Session/CSRF token
GET  /api/auth/me
GET  /api/tenants         -> 只返回当前用户的个人 tenant
GET  /api/tenants/:id/profile
```

`POST /api/tenants` 在 personal 模式返回 404；每个用户的 Tenant 是隔离边界。
