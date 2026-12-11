---
name: cml-dev
description: 'Use for Comlino implementation: app composition, API, auth/tenancy, business data, extensions and security. One skill for all backend development details.'
---

# Comlino Dev

Read [cml-check](../cml-check/SKILL.md), then
[standards](../cml-check/references/standards.md),
[code standards](../cml-check/references/code-standards.md),
[integration standards](../cml-check/references/integration-standards.md),
[status code standards](../cml-check/references/status-codes.md) and
[testing](../cml-check/references/testing.md). Load only the relevant reference for
the implementation slice below; do not create or assume separate dev sub-skills.

## 1. Code structure and file rules

Reference: [code standards](../cml-check/references/code-standards.md).

- Organize by feature. Shared packages own domain/services; Admin and Portal each own endpoint and request Schema.
- Put stable domain constants in `domain/constant/`, type definitions in `domain/types/`, and HTTP request Schema in the owning realm.
- Core owns domain/repository/service; portal/admin own endpoint/client/pages and depend
  on core. Admin operations may read the explicit Portal persistence exports.
- One endpoint file registers exactly one route; aggregate with
  `register-<feature>-endpoints.ts`.
- `index.ts` only re-exports. Use kebab-case files, PascalCase types, `.js` server imports
  and explicit React imports in TSX.
- Model -> VO conversion belongs at the endpoint boundary; services return domain models.
- Business errors use `<Feature>Codes` in `domain/status/` and the HTTP mapping in
  [status code standards](../cml-check/references/status-codes.md); framework codes cover
  auth/scope/not-found/conflict/validation.
- Comments explain invariants/why; no commented-out code or stale boilerplate.

## 2. Application composition

Reference: [admin](../cml-check/references/admin.md),
[portal](../cml-check/references/portal.md),
[console](../cml-check/references/console.md), [core](../cml-check/references/core.md).

Rules:

- `bootstrapApplication` wires config -> application -> contributions -> components.
- Presets export components/entities/sources; do not duplicate Console/Web/CLI logic.
- Place Cordis factories next to their feature. Root factories select capabilities and compose components. HTTP waits for the realm endpoint component.
- Admin and Portal use separate identity realms, tokens and resource catalogs.
- Portal personal/single provisioning is registration-time, idempotent and profile-safe.
- Extension deployment is loaded before start with `verifyLock: true`.
- Production never auto-creates schema, enables HMR or weak cookies.

## 3. API implementation

Reference: [service](../cml-check/references/service.md),
[console](../cml-check/references/console.md).

- Register through `ApiRegistry`; never raw Fastify. Add `summary`, `tags`, schemas and
  `successStatus` for OpenAPI; see [integration standards](../cml-check/references/integration-standards.md).
- Declare access explicitly:
  - `public` — anonymous;
  - `authenticated` — login only, no resource/tenant authorization;
  - `resource` — login + resource/scope;
  - `service`/`internal` — service/system identity.
- Order: auth -> scope -> authorization -> schema -> handler -> field policy/Result -> audit.
- Validate body/query/params/headers; services still enforce domain rules.
- Return safe DTOs, stable errors and correct native/stream/SSE/CSV headers.
- Tenant/resource target IDs must be rechecked; `authenticated` alone is not tenant access.
- Add 401/403/400/no-side-effect tests.

## 4. Auth and tenancy

Reference: [console](../cml-check/references/console.md),
[service](../cml-check/references/service.md).

- Tenant is the boundary; no parallel grant-group model.
- Admin/Portal identities, roles, sessions and auth keys are separate.
- Default deny; explicit DENY wins; scope/binding validity is rechecked.
- Portal role/grant/binding/user operations filter by tenant.
- Owner transfer updates IAM bindings transactionally; removal/disable invalidates cache.
- Credentials unique by `(applicationId, type, identifier)`.
- Session tokens store digests; no API-key domain is part of the current stage.
- Test cross-tenant read + mutation, system-role protection and revocation.

## 5. Domain and data

Reference: [base](../cml-check/references/base.md),
[core](../cml-check/references/core.md),
[console](../cml-check/references/console.md).

- Entity -> repository -> service -> API/DTO; keep transport/ORM out of base.
- Every tenant query applies tenant/application filters and repository row predicates.
- Protected/audit fields come from trusted context; create/update use whitelists.
- Multi-step writes are transactional; soft delete/optimistic lock/rollback explicit.
- Power-of-two field lengths, entity id field/prefix, tenant/workspace/project bases.
- Managed migrations are separate, immutable, dialect-aware; regenerate DDL after
  entity changes and provide existing-DB migration.
- Request-level business data goes through AuthorizationContext repositories; system/startup services use `database.boundaryRepository()`. Services/endpoints must not use raw EntityManager; repository implementations may use `withEntityManager` internally but must enforce scope and row predicates.

## 6. Extensions

Reference: [extensions](../cml-check/references/extensions.md). For component authoring
and extension loading, read [Cordis extension development](references/cordis-extensions.md).
For defining a business feature, publishing its contracts/services and consuming it
from another extension or app, read [business component integration](references/business-components.md).

- Manifest/targets/dependencies/paths validated; contributions remain side-effect free.
- Artifacts immutable/content-addressed with integrity/signature rules.
- `plan` has no side effects; `apply` revalidates lock/digest/target and never migrates,
  activates or restarts.
- Activation is lease/drain/timeout based; deployment verifies lock at startup.
- Extension code is trusted in-process code, not a sandbox.
- Business resources may ship `resource-catalog.yaml` with `catalogId`, domains,
  modules and localized resource groups. It is metadata only; every code must already
  exist in `registrar.resources(...)`. Built-in packages expose their own catalog file;
  applications load package catalogs at startup with `loadPackageResourceCatalogs()` and
  pass them to the realm preset.

## 7. Security and secrets

Reference: [core](../cml-check/references/core.md),
[console](../cml-check/references/console.md).

- Argon2id passwords; HMAC/digest session tokens; constant-time checks.
- AES-256-GCM with unique nonce, tag and AAD; rotation decrypts old/writes new.
- Secrets never appear in logs/errors/URLs/audit/metadata.
- Secret store operations enforce scope/purpose/ownership; masking is not authorization.
- Production key/cookie/config guards fail closed.

## 8. Package composition, bootstrap and release

- App shell owns only preset/config/deployment, shell pages, menus, login and Pactor host.
- Business domain packages: `<domain>-core` owns entity/DB/service/migrations;
  `<domain>-portal` and `<domain>-admin` own endpoint/pages/client and depend on core.
- Each realm owns its endpoint layer. For the controlled Admin persistence exception, follow the code standard.
- Package pages intended for navigation need an application sitemap menu entry.
  Module sitemap menus are ignored; navigation has one source of truth.
- Optional bootstrap files: `config/bootstrap/{roles,users}.yaml`. Admin roles use system
  scope; Portal roles are tenant-scoped and applied to bootstrapped users' tenants.
  `resources` is a flat resource-code list; `administrator: true` means all realm resources.
  Resource codes follow `<extension>.<entity>:<action>` and must be declared by the owning
  package with matching scope/targets.
- Bootstrap is idempotent; never overwrite existing passwords or duplicate bindings.
- `comlino release` builds and packages per-realm tgz plus SHA-256; a production deployment
  package additionally vendors runtime `node_modules`, SBOM/signature and `scripts/service.sh`
  over `service.mjs` for lifecycle commands.

## Workflow

```bash
pnpm typecheck
pnpm vitest run packages/<relevant>/test
pnpm build
pnpm schema:test
pnpm test
pnpm lint:arch
```

## Cross-cutting checklist

- [ ] Scope, access and tenant boundary are explicit.
- [ ] Unauthorized requests execute no handler and leave no side effects.
- [ ] Data changes are transactional and migration-aware.
- [ ] Secrets/errors/audit are safe.
- [ ] Extension/page (via cml-page) and API contracts agree.
- [ ] Negative/isolation tests added.
- [ ] Docs and schema/test counts updated.
