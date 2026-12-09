# @example/profile-admin

Admin-only profile module:

- endpoints: `GET /api/operations/profiles/preferences`,
  `GET /api/operations/profiles/preferences/:tenantId/:principalId`
- page: `example.profile.admin:preferences`
- client component: `AdminPreferenceTable`

It depends on `@example/profile-core` for entities and the cross-tenant admin
service. It has no portal endpoint or portal page. Access requires system-scope
`example.profile.admin.preference:*` resources.

## Install

```bash
pnpm --filter @example/profile-admin build
pnpm --filter @example/profile-admin pack
pnpm add -w ./example-profile-admin-0.1.0.tgz
comlino extension install ./example-profile-admin-0.1.0.tgz --target admin
```

`extension.yaml` declares `dependencies.extensions.example.profile.core`; install
core first. Enable it in `config/extensions.admin.yaml` and add the menu entry to
the admin app's `sitemap.yaml`.
