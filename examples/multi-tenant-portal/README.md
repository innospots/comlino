# 多租户 Portal 示例

使用 `profile: 'saas'`：启用多租户、workspace、project 和 TenantProfile。包含可运行的
Pactor 前端壳和全栈示例扩展 `packages/demo`（企业产品领域 + 租户选择/产品/邀请页面）。

## 功能

- 注册、登录；
- 用户可创建新的企业，新企业就是新租户；
- 邀请其他用户加入企业，被邀请人接受邀请后加入；
- 每个企业有独立的产品数据（租户级隔离）；
- 切换企业会同时更新服务端 session 记录和浏览器 cookie；
- 退出后重新登录：优先从 `comlino_last_tenant` cookie 恢复最近访问的企业并直接进入；
  没有该 cookie（或不属于该企业）时进入“选择企业”页面；
- 登录后 session 表保存当前 `tenant_id` 和 `scope_version`，手改配置的
  `multi_tenant` cookie 不会改变数据范围。

## 结构

```text
examples/multi-tenant-portal/
├── apps/portal/                    # Portal 运行壳（服务端 + Pactor/Vite 前端）
│   ├── config/application.{dev,prod}.yaml
│   ├── src/server/                 # createMultiTenantPortalApp / dev / main
│   ├── src/server/yaml/            # 登录/注册页、布局、sitemap
│   ├── src/web/                    # 前端壳：登录注册表单、租户上下文解析、导航
│   └── test/                       # API 端到端测试
├── packages/demo/                  # 全栈扩展：产品后端 + 页面/自定义组件
│   ├── migrations/                 # demo_mt_product 三方言迁移
│   ├── src/server/                 # 产品实体/仓库/服务/端点 + 资源贡献
│   ├── src/client/                 # TenantSelectorBoard / TenantProductBoard / InvitationAcceptBoard
│   └── src/pages/                  # products / select-tenant / accept-invitation 页面
├── config/extensions.portal.yaml + lock
├── data/ extensions/
├── package.json
└── README.md
```

## 配置

| 配置 | dev | prod |
|---|---|---|
| `application.id` | `example-multi-tenant` | 同 |
| `server.port` | 8103 | 8103 |
| `database.driver` | sqlite | mysql |
| `security.authKeyRef` | `PORTAL_AUTH_KEY` | 同 |

```env
COMLINO_MASTER_KEY=...
PORTAL_AUTH_KEY=...
```

## 运行

```bash
cd examples/multi-tenant-portal
pnpm setup          # 构建扩展、安装扩展、构建前端壳
pnpm dev            # http://127.0.0.1:8103
pnpm test           # 扩展单元测试 + API 端到端测试
pnpm typecheck
```

## 页面流程

```text
/login /register    登录 / 注册
/demo/select-tenant 选择企业 / 创建新企业 / 接受邀请入口
/demo/products      当前企业产品列表、新增产品、邀请成员、成员列表
/demo/accept-invitation 接受企业邀请
```

## 主要 API

```text
POST /api/auth/register
POST /api/auth/login
POST /api/auth/logout
GET  /api/tenants
POST /api/tenants                         -> 创建企业（新租户）
POST /api/auth/scope {tenantId}           -> 切换企业，更新 session + cookies
POST /api/tenants/:id/invitations         -> 生成邀请令牌
POST /api/invitations/accept {token}      -> 接受邀请加入企业
GET  /api/tenants/:id/members
GET  /api/modules/example.multi-tenant.demo/products
POST /api/modules/example.multi-tenant.demo/products
```

## Cookie 与 Session

示例通过 `security.cookie.names` 配置了独立前缀：

- `multi_session`：登录会话（HttpOnly）；
- `multi_csrf`：CSRF token；
- `multi_tenant` / `multi_workspace` /
  `multi_project`：当前数据域 cookie（服务端 session 为准，cookie 只是镜像）；
- `comlino_last_tenant`：浏览器记住的最近访问企业提示，退出登录不会清除，用于重新登录后
  直接进入；服务端仍会调用切换接口重新校验成员关系。

## 端到端验证

`apps/portal/test/multi-tenant.e2e.test.ts` 覆盖：

- 注册、登录、无企业时租户列表为空；
- 创建两个企业、切换企业时 cookie 与 session 记录（`tenant_id`、`scope_version`）更新；
- 企业产品数据隔离、伪造 cookie 不改变 session 作用域；
- 邀请成员、被邀请人注册登录并接受邀请，只能看到受邀企业数据，不能切换其他企业；
- 退出登录清理会话/作用域 cookie，重新登录后 session 回到无租户，重新切换可恢复。
