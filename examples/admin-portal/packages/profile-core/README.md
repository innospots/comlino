# @example/profile-core

Shared business core for the profile domain:

按业务领域组织，每个领域内部再分技术层：

```text
src/domains/preference/
  entity/       preference.entity.ts
  model/        preference.model.ts
  request/      preference.request.ts
  mapper/       preference.mapper.ts
  store/        preference.store.ts
  repository/   preference.repository.ts / preference.admin.repository.ts
  service/      preference.service.ts / preference.admin.service.ts
  contract.ts   resource codes / API path
  index.ts

src/domains/contact/
  ... 同样的 entity / model / request / mapper / store / repository / service
```

- `profile_preference`、`profile_contact` 两张共享表
- tenant-scoped repository 供 portal 使用
- system-scope 跨租户 reader/service 供 admin 使用
- 迁移和领域 i18n

It contains no HTTP endpoints, no pages and no realm checks. The core component
publishes the services under the Cordis key `profile`:

```ts
ctx.get('profile') // ProfileServices
```

`profile-portal` and `profile-admin` depend on this package and consume that
service key. They never construct repositories or touch the database.

## Install

```bash
pnpm --filter @example/profile-core build
pnpm --filter @example/profile-core pack
comlino extension install ./example-profile-core-0.1.0.tgz
```

The extension id is `example.profile.core`, with targets `portal` and `admin`.
Install it before the portal/admin packages; they declare it as an extension
dependency.
