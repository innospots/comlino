# @comlino/admin

## 功能

Admin 运营端 preset：独立运营身份域 + 对 Portal 业务数据的受控运营访问。

`createAdminPreset()` 会组装：

- `@comlino/console` 的 Admin 版本领域（`adm_` 用户/角色/凭证/Session/Navigation/Audit）。
- 共享 `ptl_` tenant/membership/organization/workspace/project 领域服务。
- Admin 运营服务 `AdminOperationsService`。
- `apiComponent`、`webComponent`、`httpComponent`。
- Admin contribution source（资源、导航、页面、设置、字典）。

运营接口：

| 方法 | 路径 | 资源 |
|---|---|---|
| GET | `/api/operations/tenants` | `operations.tenant:list` |
| GET | `/api/operations/tenants/:id` | `operations.tenant:read` |
| POST | `/api/operations/tenants/:id/disable` | `operations.tenant:disable` |
| GET | `/api/operations/users` | `operations.user:list` |
| GET | `/api/operations/audit` | `operations.audit:list` |

Admin 不调用 Portal HTTP；数据通过共享 Console 领域服务或共享 Portal 表读取，
生产环境依靠独立 DB 账号/授权进一步限制。

## 使用

```ts
import { createAdminPreset } from '@comlino/admin'

const preset = createAdminPreset({
  applicationId: 'example-saas',
  listen: true,
  docs: { enabled: true, title: 'Admin API' }
})
console.log(preset.components, preset.entities, preset.source)
```

## 如何挂载

推荐使用 `bootstrapApplication`：

```ts
import { bootstrapApplication } from '@comlino/core'
import { createAdminPreset } from '@comlino/admin'

const preset = createAdminPreset({ applicationId: 'example-saas', listen: true })
const app = await bootstrapApplication({
  root: process.cwd(),
  target: 'admin',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { entities: preset.entities, createSchema: false },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'ADMIN_AUTH_KEY'
    }
  }
})
```

要点：

- Admin 和 Portal 必须使用不同的 `authKeyRef`、Token issuer/audience 和数据库账号。
- 首次运营账号通过受控 bootstrap 创建，不内置 `admin/admin`。
- 创建 Admin 超级角色：

```ts
import { seedAdminSuperRole } from '@comlino/admin'

const identity = app.ctx.get('identity')
const user = await identity.register({ username: 'operator', password: 'strong-password' })
await seedAdminSuperRole(app.ctx, { userId: user.id })
```

- 生产环境 `createSchema` 必须为 false，由独立 `db migrate` 任务执行迁移。

## 示例

完整双端示例见 `examples/admin-portal/apps/admin/src/server/main.ts`。

## 测试

```bash
pnpm vitest run tests/admin.test.ts
```

覆盖 Admin preset 启动、运营账号 bootstrap、`operations.*` 接口和未认证拒绝。
