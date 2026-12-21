# @comlino/web — Module Reference

## Purpose

`@comlino/web` is the server-side Pactor adapter. It:

- loads server-side Pactor YAML pages, sitemap, layouts and fragments;
- parses packed Pactor modules (`dist-module/`, Manifest V1);
- aggregates the client sitemap (`/api/sitemap`) and serves page/fragment envelopes;
- authorizes pages independently from menu visibility;
- registers the Pactor-native runtime routes through `@comlino/service`;
- optionally adapts Vite middleware in development.

It does not contain the browser Pactor runtime or a second frontend DSL.

## Boundary

```text
base/core/service <- web <- presets/apps/extensions
```

Web does not import Console/Admin/Portal business code. Navigation and permission
data come through ports.

## Resource loading rules

- A resource root must exist and be a real directory; a symlink/file root is rejected.
- Page/sitemap/layout/fragment/module paths reject symlinks.
- Resource paths must stay under the configured root.
- Pages require `dsl: '1.0'`, a valid id and a body node with type.
- Node depth is bounded; fragments have a separate recursion limit.
- Duplicate page/layout/fragment/module ids fail.
- Sitemap paths are absolute, reject query/hash/traversal, and are normalized before
  duplicate checks.
- Page/sitemap resources use `<domain>.<entity>:<action>` resource code syntax.
- Page access is `public`, `resource`, or omitted (private by default).
- A configured installed module with invalid resources fails startup; a missing
  optional module package is left to the build report.

## Host authorization

- `WebHostService.page()` checks page existence, page access, optional page-resource
  mapping, authentication and effective resources. Anonymous access to a non-public page is
  **401**; authenticated without the grant is **403**; the route is **404** only when the
  page id is unknown.
- You cannot use menu visibility as page authorization.
- `pageResources` can add protection to public/unmarked pages; page access and
  pageResources are both required and the mapping may only tighten access.
- Pages the caller cannot open are dropped from the aggregated sitemap entirely, so the
  client never renders a menu entry that fails on navigation.
- Menus come only from the application sitemap. Module and page-package sitemaps
  declare routes; their `menus` are ignored. `group` entries are removed when all
  children are filtered out.
- Missing IAM port degrades to empty permissions, never to bypass.
- Runtime and page requests resolve the session-backed data scope; scope cookies are
  mirrors and URL query parameters are ignored. Scoped APIs independently run
  `ScopeAccessHandler`/repository enforcement before serving data.

## Runtime routes

Paths and shapes are the defaults of `@pactor-app/app`'s `SitemapApp`; the client needs no
mapping.

| Route | Policy |
|---|---|
| `GET /api/sitemap` | public, permission-filtered aggregate (app/user/permissions/pages/menus/layouts/auth/locale) |
| `GET /api/pages/:id` | public route, page-level authorization, `PageResource` envelope |
| `GET /api/fragments/:id` | public, `FragmentResource` envelope |

Removed (breaking, no compatibility layer): `/api/runtime/bootstrap`,
`/api/runtime/sitemap`, `/api/runtime/pages/:id`, `/api/runtime/modules`. Module metadata is
frozen into the client bundle at build time, so it is not served at runtime.

These use native responses, not the Result envelope, because Pactor expects its native
payloads. Page ids are namespaced `<manifest.id>:<pageId>` for packed modules; Fastify's
`:id` parameter matches them verbatim (no encoding needed). For sessions carrying
`PASSWORD_CHANGE_REQUIRED`, `/api/sitemap` adds `auth.passwordChangeRequired` and
`auth.passwordChangePath`, keeps only public pages and the configured change-password page
(`web.passwordChangePageId`, default `comlino.admin.change-password`), returns empty
permissions, and protects `/api/pages/:id` with `AUTH.PASSWORD_CHANGE_REQUIRED` (403);
`/api/fragments/:id` only serves public fragments to such sessions.

## Packed modules (`dist-module/`)

- `pactor module build` emits Manifest V1: `manifest.json`, `dsl/`, `client/`, `assets/`,
  optional `server/`. The loader reads `dist-module/manifest.json`; packages without it fall
  back to scanning `yaml/` and `module/yaml/`.
- `manifest.sitemap` is relative to `dist-module/`, not to `dslRoot`.
- Pages not listed in the module sitemap get a derived route `<basePath>/<pageId>`.
- Module assets mount read-only at `/modules/<id>/<version>/` through
  `HttpServerOptions.assets`, never through the API registry.
- A declared module id must equal the packed `manifest.id`; a mismatch fails startup.
- Extension `frontend.modules` reaches the contribution snapshot even for UI-only extensions
  (a declaration-only source is synthesized), so installing an extension wires its frontend
  module without editing the application config.
- Module ids may be hyphenated (`pactor-app-profile`); do not require reverse-domain form.

## Vite

- Vite is optional and lazily imported.
- Middleware mode reuses the existing HTTP server; no second listener. `@fastify/middie@^9`
  is an optional dependency imported only when `HttpServerOptions.middleware` is set; the
  `/api`, `/health`, `/docs`, `/assets`, `/ws` prefixes always bypass it.
- Dev host should remain loopback by default.
- `HttpServer.httpServer` exposes the shared Node listener for HMR upgrade attachment.
- Full same-port HMR upgrade handling is still an adapter boundary; production uses
  the Vite build + service static host.

## Review checklist

- [ ] Root and every resource path reject symlinks/escape.
- [ ] Page/sitemap DSL, menu structure and resource codes are validated.
- [ ] Page access is independent from menu/sitemap filtering (401 vs 403 vs 404).
- [ ] Module sitemap menus are ignored; only the application sitemap defines navigation.
- [ ] Anonymous access is denied by default for non-public pages.
- [ ] Page fragments resolve safely and terminate.
- [ ] Missing IAM port degrades to empty permissions, never access.
- [ ] Configured installed module errors and id mismatches fail startup.
- [ ] Static/YAML resources are never served through the public static root.
- [ ] Runtime routes use native responses and correct access policies.
- [ ] Page/runtime authorization relies on session-backed scope, not cookies/menus.
- [ ] Tests cover missing/symlink roots, invalid sitemap/resources, fragments and
      page authorization.

## Commands

```bash
pnpm vitest run packages/web/test
pnpm typecheck
pnpm build
```
