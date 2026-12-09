# @example/profile-portal

Portal-only profile module:

- endpoints: `GET/PUT /api/profile/preferences`, `GET/PUT /api/profile/contacts`
- pages: `example.profile.portal:preferences`, `example.profile.portal:contacts`
- client components: `ProfileCard`, `ContactCard`

It depends on `@example/profile-core` for entities and services. There is no
admin endpoint or admin page in this package.

## Install

```bash
pnpm --filter @example/profile-portal build
pnpm --filter @example/profile-portal pack
pnpm add -w ./example-profile-portal-0.1.0.tgz
comlino extension install ./example-profile-portal-0.1.0.tgz --target portal
```

`extension.yaml` declares `dependencies.extensions.example.profile.core`; install
core first. Enable it in `config/extensions.portal.yaml` and add the menu entries
to the portal app's `sitemap.yaml`.
