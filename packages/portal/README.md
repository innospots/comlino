# @comlino/portal

## 功能

Portal 终端用户端 preset：自助注册、创建/加入租户、租户上下文切换，以及共享 Console 领域。

`createPortalPreset()` 会组装：

- `@comlino/console` 的 Portal 版本领域（`ptl_` 用户/角色/凭证/Session/Navigation/Audit）。
- 共享 tenant/membership/organization/workspace/project、资源、字典、设置、文件领域。
- Portal contribution source（资源、导航、页面、设置、字典、`@comlino/ui-console` Module）。
- `apiComponent`、`webComponent`、`httpComponent`。
- 默认 multipart 上传、文档路由。

Portal 内置流程：

- `POST /api/auth/register` 自助注册。
- `POST /api/tenants` 已登录用户创建租户；同事务创建 owner membership + owner 角色/Grant/Binding。
- `POST /api/invitations/accept` 接受邀请并加入租户。
- 请求通过 `x-comlino-tenant`/`x-comlino-workspace`/`x-comlino-project` 选择 Scope；
  IAM 每次重新校验 membership、父关系和角色绑定。
- 支持 `tenant.tenant:transfer` 转移 owner；禁止移除最后 owner。

## 使用

```ts
import { bootstrapApplication } from '@comlino/core'
import { createPortalPreset } from '@comlino/portal'

const preset = createPortalPreset({
  applicationId: 'example-saas',
  listen: true,
  docs: { enabled: true, title: 'Portal API' }
})

const app = await bootstrapApplication({
  root: process.cwd(),
  target: 'portal',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { entities: preset.entities },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'PORTAL_AUTH_KEY'
    }
  }
})
```

## 如何挂载

- 直接 `bootstrapApplication`（推荐）；或手动 `new ComlinoApplication({ components: preset.components, sources: [preset.source], ... })`。
- 必须提供 `config.web.resourceRoot`，因为 preset 会挂载 `webComponent`。
- `preset.components` 已包含 `apiComponent`、`webComponent`、`httpComponent`，不要再重复添加。
- 默认开启 multipart；如需关闭可传 `multipart: false`。
- Admin 和 Portal 可以共享同一个物理数据库，但必须使用不同身份域、Auth Key 和数据库账号。
- 开发环境可 `createSchema: true`；生产必须由迁移任务建表。

## 示例

完整示例见 `examples/admin-portal/apps/portal/src/server/main.ts`。

## 测试

```bash
pnpm vitest run packages/console/test tests/plugin-integration.test.ts
```

覆盖 Portal 注册登录、租户创建、owner 授权、跨租户拒绝以及安装扩展后的路由访问。
