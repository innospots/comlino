# Comlino Standards

Canonical cross-module constraints. Every `cml-*` skill must read this file and the
relevant module reference before changing or reviewing code.

## Source of truth

1. Current source and tests.
2. These Comlino standards and module references.
3. Repository README/design docs.
4. Generic framework conventions.

If source and docs disagree, report the conflict; do not silently follow either one.
Never invent API shapes from documentation alone.

## Code and integration standards

Detailed file, naming and layer rules live in:

- [Code and file standards](code-standards.md) — feature-first directories, naming,
  one-export files, minimal module granularity and size limits (§3.1), comments and
  entity/domain/model/request/VO/mapper/repository/service/endpoint contracts.
- [Integration and access standards](integration-standards.md) — package/extension
  identities, permission resources, bootstrap roles/users, page access and OpenAPI
  metadata.
- [Status code standards](status-codes.md) — defineCodes, HTTP mapping, message keys and
  per-module business codes.
- [Database schema version management](database-schema.md) — `latest/` fresh-install
  snapshot, append-only dated `versions/`, manifests/checksums, generator workflow and
  schema upgrade safety.

The short invariant is: business code is grouped by feature; server layers are
`<feature>/{domain,repository,service,endpoint}`; one endpoint file registers one route;
classes, interfaces and constants are separate files; one implementation class per file;
services and repositories are split by business capability/aggregate; new/touched source
files stay within the minimal-module limits in
[code-standards.md §3.1](code-standards.md#31-minimal-module-granularity) (≤300 lines
per file, ≤50 lines per function, ≤15 methods per class, shallow nesting).

## Dependency direction

```text
base <- core <- service <- console <- admin / portal
              <- web
              <- extensions
                 ^
                 cli orchestrates, never becomes a runtime kernel
```

- `base` is pure contracts only: no Cordis, ORM, filesystem, network, HTTP or React.
- `core` is technical infrastructure only: no business domains or Admin/Portal imports.
- `service` owns protocol adapters and ports: no Console/business-domain imports.
- `console` owns shared identity/IAM/tenant/business domains.
- `web` owns Pactor resource loading, runtime routes and page authorization.
- `extensions` owns install/plan/apply/activation boundaries, not business features.
- `admin` and `portal` are composition presets; they must not import each other.
- `cli` orchestrates public package APIs; it does not start a second framework runtime.

## Security and authorization

- Tenant is the isolation boundary. Do not add `grantGroup` or a parallel tenant model.
- Admin and Portal are distinct identity realms and processes sharing a physical schema.
- Browser data scope is session-backed: server-side session rows store the selected
  `tenantId` / `workspaceId` / `projectId` and `scopeVersion`; scope cookies are only a
  mirror and URL query parameters never select scope. Legacy sessions fall back once and
  commit the verified selection.
- Cookie names default to `comlino_session` / `comlino_csrf` / `comlino_tenant` /
  `comlino_workspace` / `comlino_project`. Multi-service deployments sharing a hostname
  across ports (cookies ignore ports) configure distinct `security.cookie.names`; code
  must resolve names through the cookie helpers/runtime config, never hard-code them.
  Session/CSRF/scope helpers and the browser `loadRuntimeCookieNames()` must stay in sync.
- Portal with no selected data scope resolves to `none` (fail closed); non-Portal realms
  default to `system`. `security.scopeHeaders: 'service-only'` disallows scope headers for
  user principals.
- Routes accessing tenant/workspace/project data declare `dataScope: { require, ... }`;
  `ScopeAccessHandler` verifies tenant membership, parent chain and status and issues a branded
  `VerifiedDataScope` before resource authorization and schema validation. `dataScope:
  { require: 'none', reason }` is required for deliberate global-only routes.
- `GET /api/tenants` may be authenticated self-discovery (own memberships only); all
  tenant detail/mutation routes still require resource/scope authorization and membership
  verification.
- `public`: anonymous allowed.
- `authenticated`: valid Principal required, no IAM resource check, no `AuthorizationContext`.
- `resource`: valid Principal + resource/scope authorization, branded context required.
- `service`/`internal`: service/system identity required; internal also needs network policy.
- Never add `skipAuth`/`skipPermission`; the declared access policy is the switch.
- `authenticated` does not prove tenant membership or data scope. Use `resource` plus a
  `dataScope` declaration when tenant boundaries matter.
- Pactor page access currently supports `public` and `resource`; **missing `access`
  means authenticated/private**. Explicit page `authenticated` is not implemented.
- Page authorization is independent of menus. `pageResources` can add resource checks
  to pages that omit `access` or declare `public`.
- Every tenant/workspace/project query goes through `db.repository(entity, verifiedDataScope)`
  (or a legacy scoped repository with matching entity scope); scope conditions derive from
  entity inheritance, and caller filters are ANDed. Global tables use `globalRepository()`
  and explicit filters. Explicit system access uses `runAsSystem({ reason, actor })` and
  audits; raw `db.em()`/`db.raw` is never a request path.
- Secrets never appear in logs, errors, URLs, audit detail or metadata. Security
  operations fail closed.

## API and error rules

- All HTTP business routes are declared through `ApiRegistry`; no raw Fastify routes.
- Access policy and optional `dataScope` declarations are validated; invalid/missing
  declarations fail startup.
- Validation order is authentication -> scope resolution/ownership verification ->
  authorization -> schema validation -> handler.
- Request bodies use JSON Schema where practical; services still validate domain rules.
- Stable errors use `defineCodes`/status codes and safe Result envelopes.
- Do not leak SQL, stack traces, secrets, file paths or internal identifiers in errors.
- Pagination/sort fields are whitelisted with deterministic tie-breakers.
- Result/field policy applies before returning DTOs; do not serialize entities directly.

## Persistence and migrations

Database schema version management is specified in
[database-schema.md](database-schema.md). The short invariant: `schemas/database/latest/`
is the generated fresh-install snapshot; `schemas/database/versions/` is an append-only
sequence of dated, three-dialect upgrades with manifest checksums and `versions/index.json`;
never edit published versions or hand-edit `latest/`/CLI templates.

- Entity lengths follow the power-of-two rule; entities define their own ID field/prefix.
- Entity inheritance determines data-scope level; scope fields are server-assigned from
  a verified data scope and protected from overwrite, never taken from request bodies.
- Soft delete, optimistic locking and rollback behavior must be explicit.
- Generated DDL is a fresh-install artifact; existing deployments need migration.
- Session entities store `tenantId`/`workspaceId`/`projectId` and `scopeVersion`; existing
  databases use dated dialect migrations under `schemas/database/versions/` (for example
  `2026-12-15_01-session-scope/<dialect>/upgrade.sql`).
- `schemas/database/latest/` is the generated fresh-install snapshot; dated versions are
  append-only with manifest checksums and `versions/index.json`; never edit published
  versions, add a new dated version instead.
- Migration SQL is dialect-aware, immutable by checksum and independently executed.
- Application startup must not create/migrate schema in production.
- No cross-domain physical FK; validate logical references in services.

## Configuration and runtime

- Config is schema-validated, profile-merged and environment-expanded.
- Production guards reject weak cookies, HMR, wildcard CORS with credentials and
  unsupported security providers.
- Components declare truthful `provides`/`inject`, await async `apply` and clean up.
- Startup validates duplicate providers, cycles, entity conflicts and route contracts.
- Readiness reflects critical dependencies; shutdown is reverse-order and bounded.

## Extension rules

- Manifest, target, dependency, path and frontend-module validation is mandatory.
- Artifacts are immutable and content-addressed; integrity failures fail closed.
- `plan` has no side effects; `apply` revalidates revision/digest/target and recomputes the lock.
- `apply` never runs migrations, activation or restarts.
- Production deployment uses `loadDeployment({ verifyLock: true })`.
- Extension code is trusted in-process code, not a sandbox.

## Package composition

- Apps are realm shells: preset/deployment/config, shell pages, menus, login, Pactor host.
- Business domains live in `packages/<domain>-{core,portal,admin}`; core owns entities,
  DB access, services and migrations; portal/admin own realm-specific endpoint/pages/client.
- Portal/admin packages must not import each other. UI packages are per realm.
- Pactor routes are menu-driven; package pages need an application sitemap menu entry.
  Module sitemap menus are ignored; the app is the single navigation source.
- Custom React client components import React explicitly (classic JSX build).
- Optional bootstrap: `config/bootstrap/{roles,users}.yaml`; `resources` is a flat list.
  Admin roles system-scoped; Portal roles tenant-scoped. Idempotent, no password overwrite.
- `comlino release` produces per-realm tgz + SHA-256; production deployment packages add
  vendored runtime dependencies, SBOM/signature and `scripts/service.sh`/`service.mjs`.
- Local packaging/deployment output uses `distribution/` and is git-ignored (`*.tgz`,
  `distribution/`); packed tarballs are build artifacts and must not be committed.

## Composition presets

- Admin and Portal share Console code but never share tokens, sessions or HTTP calls.
- Admin operations use `admin.*` resources at system scope and must audit; `operations.*`
  remains a compatibility alias only.
- Portal profiles/capabilities must consistently drive components, entities, resources,
  routes and HTTP startup dependencies.
- Capability defaults must be explicit: omitted profile keeps compatibility; custom
  enables only declared optional modules.
- Tenant provisioning/profile `ensure` must be idempotent and never overwrite user data.
- Preset packages expose composition only; do not duplicate domain logic.

## CLI rules

- CLI orchestrates public APIs and does not become a runtime.
- Required arguments, profile, target, driver, dialect and extension IDs are validated.
- Generated projects must be self-consistent: package dependencies, profile config,
  runtime entry, tests and production schema flags.
- `prod` rejects unsigned extensions and dev-only local links.
- Commands close DB/ORM resources on failure and treat skipped live-DB tests as unverified.

## Code quality and documentation

- Keep code concise. No speculative abstractions, duplicated logic or unused exports.
- Apply minimal module granularity ([code-standards.md §3.1](code-standards.md#31-minimal-module-granularity)):
  split oversized services/repositories/endpoints by capability, keep one implementation
  class per file, avoid god classes and never add `utils.ts`/`helpers.ts`/`common.ts`
  dumping files; do not split into meaningless wrappers just to satisfy a line count.
- Remove dead code, unused dependencies, stale comments and empty directories.
- Validate at trust boundaries; fail with stable errors; clean up on failure.
- Public behavior changes require README/design references and tests.
- Update test counts, command matrices, schema notes and skill references together.
- Comments explain invariants/why, not restate code.
- Do not weaken tests to hide regressions.

## Required verification

Use the narrowest test first, then the full gate when code or contracts changed:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm schema:test
pnpm lint:arch
git diff --check
```

For live DB behavior run the opt-in MySQL/PostgreSQL suite; otherwise report it as skipped.
See [testing.md](testing.md) for required negative cases.
