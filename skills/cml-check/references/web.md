# @comlino/web — Module Reference

## Purpose

`@comlino/web` is the server-side Pactor adapter. It:

- loads server-side Pactor YAML pages, sitemap, layouts and fragments;
- builds bootstrap/page/sitemap/modules payloads;
- authorizes pages independently from menu visibility;
- registers `/api/runtime/*` routes through `@comlino/service`;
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
  mapping, authentication and effective resources.
- You cannot use menu visibility as page authorization.
- `pageResources` can add protection to public/unmarked pages; an explicit page
  `access.type: resource` takes precedence.
- Sitemap entries with no `resource` are public; private pages need an explicit resource
  or must be omitted from the public sitemap.
- `bootstrap` returns Pactor-native app/user/permissions/menus/layout/locale/timezone/modules.
- Missing IAM/navigation ports degrade to empty permissions/menus, not bypass.

## Runtime routes

| Route | Policy |
|---|---|
| `GET /api/runtime/bootstrap` | public |
| `GET /api/runtime/pages/:id` | public route, page-level authorization |
| `GET /api/runtime/sitemap` | public, permission-filtered |
| `GET /api/runtime/modules` | authenticated |

These use native responses, not the Result envelope, because Pactor expects its native
payloads.

## Vite

- Vite is optional and lazily imported.
- Middleware mode reuses the existing HTTP server; no second listener.
- Dev host should remain loopback by default.
- Full same-port HMR upgrade handling is still an adapter boundary; production uses
  the Vite build + service static host.

## Review checklist

- [ ] Root and every resource path reject symlinks/escape.
- [ ] Page/sitemap DSL and resource codes are validated.
- [ ] Page access is independent from menu/sitemap filtering.
- [ ] Anonymous access is denied by default for non-public pages.
- [ ] Page fragments resolve safely and terminate.
- [ ] Missing ports degrade to empty permissions/menus, never access.
- [ ] Configured installed module errors fail startup.
- [ ] Static/YAML resources are never served through the public static root.
- [ ] Runtime routes use native responses and correct access policies.
- [ ] Tests cover missing/symlink roots, invalid sitemap/resources, fragments and
      page authorization.

## Commands

```bash
pnpm vitest run packages/web/test
pnpm typecheck
pnpm build
```
