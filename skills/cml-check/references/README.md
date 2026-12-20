# Comlino Check References

Canonical constraints owned by `cml-check`. Functional skills reference these files;
they must not duplicate or contradict them.

## Standards

- [Standards](standards.md) — cross-module security, boundary, API, data, extension,
  app composition and quality rules.
- [Code standards](code-standards.md) — feature-first directories, naming, file
  constraints, comments and entity/model/request/VO/repository/service/endpoint rules.
- [Integration standards](integration-standards.md) — package/extension wiring, permission
  resources, bootstrap roles/users and OpenAPI metadata.
- [Status code standards](status-codes.md) — defineCodes namespaces, HTTP mapping, i18n keys
  and per-module business status codes.
- [Testing](testing.md) — required test layers and negative cases.
- [Database schema version management](database-schema.md) — `latest/` snapshot, dated
  immutable `versions/`, manifests/checksums, generator workflow and upgrade safety.
- [Review checklist](review-checklist.md) — audit coverage checklist.

## References by implementation area

- `@comlino/base` → [base.md](base.md)
- `@comlino/core` → [core.md](core.md)
- `@comlino/service` → [service.md](service.md)
- `@comlino/console` → [console.md](console.md)
- `@comlino/web` → [web.md](web.md)
- `@comlino/extensions` → [extensions.md](extensions.md)
- `@comlino/admin` → [admin.md](admin.md)
- `@comlino/portal` → [portal.md](portal.md)
- `@comlino/cli` → [cli.md](cli.md)

These are reference documents, not package-oriented skills. Functional skills choose the
relevant references plus the global standards and testing rules.

## Development use

The workflow and review checklist sections inside the relevant references are the
development-use guide:

- base: pure contracts and boundary tests;
- core: runtime, data/migrations, security, storage and lifecycle;
- service: API registry/HTTP/auth ports/validation/response modes;
- console: identity/IAM/tenant/settings/audit;
- web: YAML resource loading, page/sitemap authorization, runtime routes;
- extensions: validate/pack/install/enable/plan/apply/migrate/load;
- admin/portal: preset composition and realm isolation;
- cli: scaffolding, generation, lifecycle and local commands.

## Source of truth

When a reference conflicts with code, inspect and cite the current implementation:

```bash
sed -n '1,220p' packages/<module>/src/index.ts
rg "<symbol>" packages/<module>/src packages/<module>/test
pnpm typecheck
pnpm test
```

Report conflicts as documentation/design issues; do not invent an API.

## Related repository docs

- `packages/*/README.md`
- `docs/comlino-design-v1/`
- `schemas/`
- [Skills index](../../README.md)
