---
name: cml-page
description: Use for Pactor pages and UI: YAML pages, sitemap, navigation, fragments, modules, page access, bootstrap/static host and page dataSources.
---

# Comlino Page

Read [cml-check](../cml-check/SKILL.md), then
[standards](../cml-check/references/standards.md),
[code standards](../cml-check/references/code-standards.md),
[integration standards](../cml-check/references/integration-standards.md) and
[testing](../cml-check/references/testing.md). Web-specific rules are in
[web](../cml-check/references/web.md).

## Page access matrix

| Requirement | Page declaration |
|---|---|
| anonymous | `access: { type: public }` |
| login only | omit `access` (default private/authenticated) |
| login + resource | `access: { type: resource, resource: ... }` |

Current page access supports only `public` and `resource`. Explicit page
`authenticated` is not implemented. `pageResources` can add a resource constraint to
public/omitted pages; page-level resource takes precedence. Menus never authorize.

## Rules

- YAML stays server-side; never expose `server/yaml`, config or modules as static files.
- Validate page/sitemap/fragment ids, paths, access and module targets at load.
- Reject traversal, symlink escapes, duplicate ids/paths/resources/fragments.
- Runtime routes are `/api/sitemap`, `/api/pages/:id`, `/api/fragments/:id` — the
  `SitemapApp` defaults. All are public routes with internal authorization; there is no
  separate `bootstrap` or `modules` endpoint.
- Menus come from the application `sitemap.yaml` only. A module's sitemap contributes pages,
  never navigation. One menu source of truth.
- The aggregated sitemap is filtered by effective resources and page access, but
  `/api/pages/:id` must re-authorize: menu visibility is not authorization.
  401 = not signed in, 403 = signed in without the grant, 404 = unknown page.
- Packed module pages are namespaced `<manifest.id>:<pageId>` with routes under
  `manifest.basePath`; assets mount at `/modules/<id>/<version>/`.
- Page dataSource APIs independently enforce auth/resource/tenant rules.
- App shell YAML owns home/login/layouts and menus; business pages live in package Pactor
  Modules (`packages/<domain>-portal|admin`), not in `apps`.
- Pactor routes are menu-driven: a module page without an app `sitemap.yaml` menu entry is
  404 on direct navigation. Add a `pageId` reference after installing a module.
- Client and page code are grouped by feature: `src/client/<feature>/` and
  `src/pages/<feature>/`. `src/client/index.tsx` only aggregates feature exports.
- Custom React client components must explicitly `import React from 'react'` because the
  current Pactor build uses classic JSX. Do not import `@comlino/*` or Node APIs.
- Module client messages live beside the feature and should cover every declared key in
  all supported locales; page DSL `title` remains a literal until an app-level
  locale/title-key design exists.
- Native runtime responses are not Result envelopes.
- Keep Pactor DSL native; do not invent a second page schema.

## Workflow

```bash
pnpm vitest run packages/web/test
pnpm typecheck
pnpm build
```

## Checklist

- [ ] Access matrix behavior is tested (public/default-private/resource).
- [ ] `pageResources` precedence is tested.
- [ ] YAML/path/symlink/fragment validation holds.
- [ ] Menus cannot bypass page checks.
- [ ] Runtime route access and response shape are correct.
- [ ] Static roots expose only public assets.
