# 多租户 Portal 示例

使用 `profile: 'saas'`：启用多租户、workspace、project 和 TenantProfile。

## 结构

```text
examples/multi-tenant-portal/
├── apps/portal/                    # Portal 运行壳
│   ├── config/application.{dev,prod}.yaml
│   ├── config/bootstrap/
│   ├── src/server/app.ts           # createMultiTenantPortalApp
│   ├── src/server/main.ts
│   ├── src/server/yaml/
│   └── test/app.test.ts
├── packages/demo/                  # 可安装 Pactor 页面包
├── config/extensions.portal.yaml + lock
├── data/ extensions/
├── package.json
└── README.md
```

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-multi-tenant` | 同 |
| `server.port` | 8093 | 8093 |
| `database.driver` | sqlite | mysql |
| `security.authKeyRef` | `PORTAL_AUTH_KEY` | 同 |
| `web.modules` | `@comlino/ui-console`、`@comlino/ui-portal` | 同 |

```env
COMLINO_MASTER_KEY=...
PORTAL_AUTH_KEY=...
```

## 运行

```bash
cd examples/multi-tenant-portal
pnpm setup
pnpm dev            # http://127.0.0.1:8093/docs
pnpm test
pnpm typecheck
```

模块页面：`example.multi-tenant.demo:overview`，菜单在 app sitemap 中引用。

## 启动初始化

`bootstrapPortal(app.ctx, { root: appRoot, tenantMode: 'multi' })`；没有
`apps/portal/config/bootstrap` 文件时跳过。多租户模式下角色是 tenant-scoped，
需要先创建/加入 tenant。

## 流程

```text
POST /api/auth/register
POST /api/auth/login                      -> Set-Cookie: comlino_session, comlino_csrf
POST /api/tenants                         -> 创建租户
GET  /api/tenants                         -> 查看可访问租户
POST /api/auth/scope {tenantId}           -> Set-Cookie: comlino_tenant（选择租户）
POST /api/workspaces                      -> 创建 workspace
POST /api/workspaces/:id/projects         -> 创建 project
POST /api/auth/scope {tenantId, workspaceId[, projectId]}
                                          -> 收窄到 workspace / project
```

选择由服务端写进 cookie，客户端不需要逐请求附加 scope header，URL 里也不出现
tenant id。所有 tenant/workspace/project 请求仍由 IAM 重新校验 membership、scope
和绑定；手改 cookie 指向别人的租户只会得到 403/404。
