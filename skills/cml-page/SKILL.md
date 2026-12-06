---
name: cml-page
description: Use for Pactor pages and UI: YAML pages, sitemap, navigation, fragments, modules, page access, bootstrap/static host and page dataSources.
---

# Comlino Page

Read [cml-check](../cml-check/SKILL.md), then
[standards](../cml-check/references/standards.md) and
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
- Runtime bootstrap/pages/sitemap are public routes with internal authorization;
  modules is authenticated.
- Sitemap is filtered by effective resources, but page lookup must re-authorize.
- Page dataSource APIs independently enforce auth/resource/tenant rules.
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
