# Comlino Testing Standards

Tests are the evidence for the contracts in [standards.md](standards.md). A green
happy path is not completeness; every changed security, isolation, lifecycle or failure
path needs a negative test.

## Test layers

| Layer | Location | Purpose |
|---|---|---|
| unit/contract | `packages/<module>/test` | pure rules, edge cases, failure paths |
| integration | `tests/*.test.ts` | presets, installed extensions, schema artifacts |
| schema | `tests/database-schema.test.ts` | latest DDL, seed idempotency, dialect catalog, dated version checksums/index, CLI template sync |
| live dialect | `tests/database-dialects.test.ts` | real MySQL/PostgreSQL behavior, opt-in |
| CLI | `packages/cli/test` | generated projects and extension lifecycle |
| app/e2e | project tests | real browser/HTTP flows where available |

## Required negative cases

### Base/core

- malformed Scope/predicate/sort/pagination;
- forged `AuthorizationContext` and forged/non-branded `VerifiedDataScope`;
- entity-inheritance data scope (`none`/tenant/workspace/project too shallow), scope-field
  overwrite rejection, global vs scoped repository separation, caller filters ANDed;
- explicit `runAsSystem` missing reason rejection and `SCOPE_SYSTEM_ACCESS` audit;
- rollback, optimistic lock conflict, soft delete, unique/conflict;
- invalid key/token/ciphertext/AAD/rotation; secret leakage;
- component cycle/missing inject/duplicate provider/cleanup failure;
- migration checksum/lock/dirty/dialect edge cases;
- config production guards and unknown/secret plaintext config.

### Database schema version management

- published dated version SQL/manifest checksum tamper or mismatch fails the generator and
  schema tests; never bypass checksum or rewrite history manifests;
- missing dialect `upgrade.sql`, wrong directory id/date, non-contiguous `schemaVersion` or
  `fromSchemaVersion`/`toSchemaVersion`, or disagreement between `versions/index.json` and
  `latest/manifest.json` fails;
- `schemas/database/latest/` and `packages/cli/templates/database/` must match exactly,
  including `manifest.json`;
- latest seed DML is idempotent on repeated execution; SQLite latest DDL creates the
  expected tables/session data-scope columns;
- MySQL/PostgreSQL latest DDL table/index/name-length catalogs match;
- live MySQL/PostgreSQL upgrade replay is verified when both database URLs are provided;
  otherwise report it as skipped/unverified.

### Service

- missing/invalid authentication and malformed scope selector; malformed cookies skipped;
- URL query scope parameters ignored for every method; session data scope authoritative
  over edited cookies and stale cookies resynced;
- Portal no-selection resolves `none`; `security.scopeHeaders: 'service-only'` ignores
  scope headers for users;
- `public` vs `authenticated` vs `resource` vs `service/internal`;
- `dataScope` declaration validation (public/scoped and mutating non-resource rejection);
- `ScopeAccessHandler` ownership chain, optional workspace/project membership, 401/404/403
  without executing the handler, legacy-session verified commit;
- body/query/params/header schema failures;
- CSRF/CORS/CSP/static traversal;
- Result field policy, unknown errors, request IDs;
- native/stream/SSE/CSV/204 and disconnect cleanup.

### Console

- cross-tenant reads **and mutations** by ID; non-member switch rejected with no
  session/cookie mutation;
- role/grant/binding tenant filtering; system-role protection;
- owner transfer and membership removal authorization;
- session data-scope persistence (`tenantId`/`workspaceId`/`projectId`/`scopeVersion`),
  `SCOPE_SELECTED` / `SCOPE_DENIED` audit, `none` scope rejection;
- settings realm/scope/security floor; dictionary/navigation removal and overrides;
- credential/setting unique keys;
- audit idempotency and route audit persistence.
- OTP: digest-only storage, event payload delivery, cooldown/reissue, expiry, attempt lockout,
  one-time concurrent consume, cross-realm/purpose/channel/target rejection and listener
  failure tolerance; password reset anti-enumeration, session revocation and no-code audit;
  registration/contact-binding `security.otp.enabled` on/off and transactional consume.

### Web / pages

- missing/symlink root, traversal, duplicate page/path/resource/fragment;
- malformed DSL and invalid page/sitemap access;
- anonymous page denial, `public`, missing access (private), resource page;
- `pageResources` mapping override;
- sitemap filtering, fragments and runtime route behavior.

### Extensions

- malformed/unsafe manifest, target intersection, version/dependency conflicts;
- artifact tamper/integrity/signature/provenance;
- desired/lock malformed, plan no side effects, apply digest/revision/target mismatch;
- activation failure, DRAINING timeout, reverse dependency;
- `loadDeployment` lock verification and unplanned artifacts;
- migration failure/dirty state and restart boundary.

### Admin / Portal / CLI

- Admin/Portal realm and key isolation; no Portal HTTP access; cross-realm OTP codes are
  rejected by the other realm's endpoints;
- Admin operations require `admin.*` and system scope; audit is written;
- profiles produce matching components/entities/resources/routes;
- personal/single provisioning idempotency and profile preservation;
- CLI create/generate/validation/extension lifecycle;
- CLI invalid names, IDs, targets, dialects, profiles and production unsigned rejection.

## Commands

```bash
pnpm typecheck
pnpm vitest run packages/<module>/test
pnpm test
pnpm build
pnpm schema:test
pnpm lint:arch
git diff --check
```

Extension integration:

```bash
pnpm vitest run tests/plugin-integration.test.ts
```

Live dialect tests require both URLs:

```bash
COMLINO_TEST_MYSQL_URL=... COMLINO_TEST_POSTGRES_URL=... pnpm test
```

If the URLs are absent, explicitly report `database-dialects` as skipped/unverified.

## Evidence rules

- Record the exact commands run and pass/skip counts.
- A test that only mocks the security boundary does not prove the boundary.
- Assert no side effect after rejection where relevant (row unchanged, no session, no audit).
- Scope isolation tests must cover session-authoritative cookies, `none` fail-closed,
  entity inheritance filtering and explicit `runAsSystem` audit; do not mock away the
  ScopeAccessHandler/DataRepository boundary.
- Prefer focused regression tests over broad snapshots.
- Do not weaken an existing assertion to make a change pass.
- Do not claim a live-database or browser flow was verified without evidence.
- Update the implementation matrix and test counts when the suite changes.

## Browser acceptance for realm and permission changes

Use `ego-browser` for browser verification, per root `AGENTS.md`. Start Admin and Portal against isolated
test data. With browser sessions, check login, visible navigation, page loading and
at least one real data action per changed feature. Test both a permitted actor and a
limited actor against the backing API rather than inferring authorization from a
hidden menu. Check anonymous, cross-realm and cross-tenant requests, plus cookie CSRF
on a write. Record which pages, actors and status codes were exercised and any
database dialects that were skipped.
