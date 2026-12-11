# @example/profile-portal

Portal-only profile module:

- endpoints: `GET/PUT /api/modules/example.profile.portal/preferences`, `GET/PUT /api/modules/example.profile.portal/contacts`
- pages: `example.profile.portal:preferences`, `example.profile.portal:contacts`
- client components: `ProfileCard`, `ContactCard`

The package is organized by business feature, and each feature owns its server
endpoint layer, client bundle and page DSL:

```text
src/server/preference/{domain/{request,vo},endpoint,mapper}/
src/server/contact/{domain/{request,vo},endpoint,mapper}/
src/client/preference/{components,models,styles,messages}/
src/client/contact/{components,models,styles,messages}/
src/pages/preference/preferences.page.yaml
src/pages/contact/contacts.page.yaml
```

Each `*.endpoint.ts` file registers exactly one route. `src/client/index.tsx`
only aggregates feature exports; it contains no business component.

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
