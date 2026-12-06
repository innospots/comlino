# Comlino Module References

These are the reference documents used by the single `comlino-check` skill.
They are not separate skills.

## Read by module

- `@comlino/base` → [base.md](base.md)
- `@comlino/core` → [core.md](core.md)
- `@comlino/service` → [service.md](service.md)
- `@comlino/console` → [console.md](console.md)
- `@comlino/web` → [web.md](web.md)
- `@comlino/extensions` → [extensions.md](extensions.md)

For the compact module development workflows, use [development.md](development.md).

Each module reference contains:

- purpose and dependency boundary;
- source/export map;
- development rules and workflow;
- review checklist;
- common mistakes.

## Module selection

| Task | Read |
|---|---|
| Status codes, errors, Result, pagination, Scope, Predicate, i18n, identity | [base.md](base.md) |
| Runtime lifecycle, contributions, config, logging, database, repositories, migrations, security, cache, storage, scheduler, events | [core.md](core.md) |
| API registry, HTTP adapter, auth ports, validation, Result/OpenAPI/SSE/CSV | [service.md](service.md) |
| Shared Console identity/IAM/tenant/organization/settings/audit/files domains | [console.md](console.md) |
| Pactor YAML loader, bootstrap/pages/sitemap, page authorization, Vite adapter | [web.md](web.md) |
| Manifest, artifact store, desired/lock, plan/apply, resolution, activation, loadDeployment | [extensions.md](extensions.md) |
| Review/audit workflow and severity/report format | [../SKILL.md](../SKILL.md) |
| Full review checklist | [review-checklist.md](review-checklist.md) |

## Development use

The "Development workflow" and "Review checklist" sections inside each module
reference are the development-use guide:

- base: pure contracts, status/scope/predicate changes, base tests;
- core: component/entity/repository/migration/security changes, core tests;
- service: API registry/HTTP/ports/validation/response modes, service tests;
- console: shared identity/IAM/tenant/settings/audit/file domains, console tests;
- web: YAML resource loading, page/sitemap authorization, runtime routes, web tests;
- extensions: validate/pack/install/enable/plan/apply/migrate/load workflow.

## Source of truth

When a reference conflicts with code, inspect and cite the current implementation:

```bash
sed -n '1,220p' packages/<module>/src/index.ts
rg "<symbol>" packages/<module>/src packages/<module>/test
pnpm typecheck
pnpm test
```

Report conflicts as documentation/design issues; do not invent a new API.

## Related repository docs

- `packages/base/README.md`
- `packages/core/README.md`
- `packages/extensions/README.md`
- `docs/comlino-design-v1/`
- `schemas/`
