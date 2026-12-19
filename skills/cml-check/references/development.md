# Comlino Module Development Guides

These are reference guides used by `cml-check`; they are not separate skills. Before any
module guide, apply [code-standards.md](code-standards.md) and
[integration-standards.md](integration-standards.md).

## base

Read [base.md](base.md) before changing status codes, errors, Result, pagination,
Scope, Predicate, identity, i18n or another pure contract.

Workflow:

```text
locate the owning module
  -> keep it pure TypeScript
  -> export the intentional public API
  -> add contract/edge-case tests
  -> run packages/base tests + typecheck
```

```bash
pnpm vitest run packages/base/test
pnpm typecheck
```

Stop if the change needs Cordis, ORM, filesystem, network, HTTP or React; move it to core.

## core

Read [core.md](core.md) before changing runtime, contributions, config, logging/i18n,
database/entities/repositories/migrations, security, storage, cache or scheduler.

Workflow:

```text
choose the owning core subsystem
  -> preserve the dependency direction (base <- core)
  -> add validation/failure handling
  -> bind effects to component cleanup
  -> add isolation/security/migration tests
  -> run core tests + full gate
```

```bash
pnpm vitest run packages/core/test
pnpm typecheck
pnpm build
pnpm schema:test
```

For dialect changes, run the opt-in MySQL/PostgreSQL tests from CI or a disposable database.

## service

Read [service.md](service.md) before changing the API registry, Fastify adapter,
authentication/authorization ports, validation, Result/exception mapping, OpenAPI,
SSE or CSV.

Workflow:

```text
identify the protocol boundary
  -> keep domain rules out of service
  -> preserve auth -> scope resolution/ownership verification -> authorization -> schema
  -> test failure, malformed input and response modes
  -> run service tests + typecheck
```

```bash
pnpm vitest run packages/service/test
pnpm typecheck
```

Do not import Console or business domains; use the AuthProvider/AuthorizationPort ports.

## console

Read [console.md](console.md) before changing identity, IAM, tenants, workspace/project,
navigation, dictionaries, settings or audit.

Workflow:

```text
choose the owning domain
  -> add service validation and explicit tenant/realm/global data boundaries
  -> declare `dataScope` on scoped routes and use entity-scoped `DataRepository`/global repos
  -> keep transactions and owner/role side effects consistent
  -> add endpoint access + body schema + safe DTO
  -> update contribution/projection if public
  -> add cross-tenant and regression tests
  -> regenerate DDL for entity metadata changes
  -> run console tests + schema gate + full test
```

```bash
pnpm vitest run packages/console/test
pnpm typecheck
pnpm build
pnpm schema:test
```

Do not put Fastify/Pactor code in Console, and do not rely on a menu or UI check for
authorization. Entity changes require regenerated DDL and a real migration for existing
databases.

## web

Read [web.md](web.md) before changing the Pactor resource loader, page/sitemap
authorization, bootstrap payloads, runtime routes or the Vite adapter.

Workflow:

```text
identify the resource/host boundary
  -> keep YAML server-side and out of public static roots
  -> preserve page-level authorization independent of menus
  -> preserve symlink/path/resource validation
  -> add loader and host tests
  -> run web tests + typecheck
```

```bash
pnpm vitest run packages/web/test
pnpm typecheck
```

Do not move business rendering or Console IAM into this package.

## extensions

Read [extensions.md](extensions.md) before changing manifest validation, artifact storage,
desired/lock state, plan/apply, dependency resolution, activation or deployment loading.

Workflow:

```text
manifest/package
  -> contributions (pure)
  -> runtime component
  -> migrations
  -> validate -> pack -> install -> enable
  -> plan -> apply -> migrate -> restart
  -> loadDeployment({ verifyLock: true })
```

```bash
pnpm vitest run packages/extensions/test
pnpm vitest run tests/plugin-integration.test.ts
pnpm typecheck
```

Never make `apply` run migrations, activation or a restart. Treat extension code as
trusted, reviewed in-process code; it is not a sandbox.
