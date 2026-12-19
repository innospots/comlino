---
name: cml-page
description: 'Use for Pactor pages and UI: YAML pages, sitemap, navigation, fragments, modules, page access, static host and page dataSources.'
---

# Comlino Page

Read [cml-check](../cml-check/SKILL.md), then
[standards](../cml-check/references/standards.md),
[code standards](../cml-check/references/code-standards.md),
[integration standards](../cml-check/references/integration-standards.md) and
[testing](../cml-check/references/testing.md). Web-specific rules are in
[web](../cml-check/references/web.md).
For frontend module structure, build, packing and Vite discovery, read
[frontend modules](references/frontend-modules.md).

## Page access matrix

| Requirement | Page declaration |
|---|---|
| anonymous | `access: { type: public }` |
| login only | omit `access` (default private/authenticated) |
| login + resource | `access: { type: resource, resource: ... }` |

Current page access supports only `public` and `resource`. Explicit page
`authenticated` is not implemented. `pageResources` can add a resource constraint to
public/omitted pages; page access and pageResources are both required and the mapping
can only add a constraint, never relax it. Menus never authorize.

## Rules

- YAML stays server-side; never expose `server/yaml`, config or modules as static files.
- Validate page/sitemap/fragment ids, paths, access and module targets at load.
- Reject traversal, symlink escapes, duplicate ids/paths/resources/fragments.
- Runtime routes are `/api/sitemap`, `/api/pages/:id`, `/api/fragments/:id` — the
  `SitemapApp` defaults. All are public routes with internal authorization; there is no
  separate `bootstrap` or `modules` endpoint.
- Navigation is defined only by the application sitemap. Module and page-package
  sitemaps declare page routes; their `menus` are ignored. A module page is
  navigable only when the application sitemap references its global `pageId`.
- The aggregated sitemap is filtered by effective resources and page access, but
  `/api/pages/:id` must re-authorize: menu visibility is not authorization.
  401 = not signed in, 403 = signed in without the grant, 404 = unknown page.
- Packed module pages are namespaced `<manifest.id>:<pageId>` with routes under
  `manifest.basePath`; assets mount at `/modules/<id>/<version>/`.
- Page dataSource APIs independently enforce auth/resource/tenant rules. Browser data
  scope is session-backed (cookies are mirrors, URL query parameters are ignored) and
  scoped APIs declare `dataScope` so `ScopeAccessHandler` verifies ownership before the
  handler. Client code may call `switchScope()` for explicit selection changes and listen
  for `SCOPE_CHANGED_EVENT` to refresh mounted dataSources; never derive or persist
  authority from cookies.
- App shell YAML owns home/login/layouts and menus; business pages live in package Pactor
  Modules (`packages/<domain>-portal|admin`), not in `apps`.
- The Pactor host builds navigable routes from the application menu tree. Supply a
  valid global `pageId` in the application sitemap for pages intended to be navigable;
  test direct navigation as well as the page API.
- Client and page code are grouped by feature: `src/client/<feature>/` and
  `src/pages/<feature>/`. `src/client/index.tsx` only aggregates feature exports.
- Custom React client components must explicitly `import React from 'react'` because the
  current Pactor build uses classic JSX. Do not import `@comlino/*` or Node APIs.
- Module client messages live beside the feature (`src/client/<feature>/<feature>.messages.ts`)
  and should cover every declared key in all supported locales. Server messages live in
  `<extension>/resources/i18n/<locale>.json` and are registered with
  `registrar.messages(namespace, './resources/i18n')`; app-shell messages live in
  `apps/<realm>/src/web/i18n/`. Page props use `"${t('key')}"`; do not put author-time
  `$i18n` objects into ordinary client props because the client runtime does not resolve
  them to strings. Page DSL `title` remains a literal until an app-level title-key design
  exists.
- First-level pages use `PageHeader` as the first content block and do not declare
  `Breadcrumb`. Detail pages use a back button followed by `PageHeader`.
- Avoid duplicate shell/page padding; page components own their spacing so routes start
  at a consistent vertical position.
- Table action columns use text links (`variant: link`), stay at the right with
  `fitContent: true`, and center their header and inline action content.
- Rail navigation is an application-specific choice, not a framework-wide admin
  requirement. When an app implements it, primary items are icon-only with hover
  labels. The secondary tree may be a permanent in-page column or the Pactor
  `Navigation` rail's secondary overlay; pick one per app and do not turn it into a
  shared layout dependency. Session menus expose `key/label/children`; normalize them
  in that app's own component.
- Theme switching uses Pactor contracts: color mode writes `data-pactor-theme`; installable
  skins come from `@pactor-app/theme` (`applyTheme`, `data-pactor-skin`,
  `localStorage['pactor.theme']`). Do not reimplement the skin list or overwrite skin
  tokens in page CSS. Keep color-mode and skin storage keys separate.
- Resource catalogs use `resource-catalog.yaml` at the package/extension root (or
  `resources/` / `META-INF/innos-resources/`); metadata uses `catalogId`, not `pluginId`.
  Domains group functional areas, modules name objects, resource entries provide
  localized names and `view` / `operation` groups.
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
- [ ] `pageResources` union/tightening semantics are tested.
- [ ] YAML/path/symlink/fragment validation holds.
- [ ] Menus cannot bypass page checks.
- [ ] Runtime route access and response shape are correct.
- [ ] Static roots expose only public assets.
