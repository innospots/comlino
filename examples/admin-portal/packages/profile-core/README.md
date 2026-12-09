# @example/profile-core

Shared business core for the profile domain:

业务功能优先，功能内部再分技术层：

```text
src/preference/
  domain/
    constants/    preference.constants.ts / preference.admin.constants.ts
    entity/       preference.entity.ts
    model/        preference.model.ts / preference.admin.model.ts
    request/      preference.request.ts
    status/       preference.status.ts (PROFILE_PREFERENCE.*)
    mapper/       preference.mapper.ts / preference.admin.mapper.ts
    store/        preference.store.ts
  repository/     preference.repository.ts / preference.admin.repository.ts
  service/        preference.service.ts / preference.admin.service.ts
  index.ts

src/contact/
  domain/{constants,entity,model,request,mapper,store}/
  repository/     contact.repository.ts
  service/        contact.service.ts
  index.ts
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
