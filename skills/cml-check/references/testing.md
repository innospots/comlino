# Comlino Testing Standards

Tests are the evidence for the contracts in [standards.md](standards.md). A green
happy path is not completeness; every changed security, isolation, lifecycle or failure
path needs a negative test.

## Test layers

| Layer | Location | Purpose |
|---|---|---|
| unit/contract | `packages/<module>/test` | pure rules, edge cases, failure paths |
| integration | `tests/*.test.ts` | presets, installed extensions, schema artifacts |
| schema | `tests/database-schema.test.ts` | fresh DDL, seed idempotency, dialect catalog |
| live dialect | `tests/database-dialects.test.ts` | real MySQL/PostgreSQL behavior, opt-in |
| CLI | `packages/cli/test` | generated projects and extension lifecycle |
| app/e2e | project tests | real browser/HTTP flows where available |

## Required negative cases

### Base/core

- malformed Scope/predicate/sort/pagination;
- forged `AuthorizationContext`; resource/scope mismatch;
- cross-tenant query, missing membership and row-predicate bypass;
- rollback, optimistic lock conflict, soft delete, unique/conflict;
- invalid key/token/ciphertext/AAD/rotation; secret leakage;
- component cycle/missing inject/duplicate provider/cleanup failure;
- migration checksum/lock/dirty/dialect edge cases;
- config production guards and unknown/secret plaintext config.

### Service

- missing/invalid authentication and malformed scope selector;
- `public` vs `authenticated` vs `resource` vs `service/internal`;
- 401/403 without executing the handler;
- body/query/params/header schema failures;
- CSRF/CORS/CSP/static traversal;
- Result field policy, unknown errors, request IDs;
- native/stream/SSE/CSV/204 and disconnect cleanup.

### Console

- cross-tenant reads **and mutations** by ID;
- role/grant/binding tenant filtering; system-role protection;
- owner transfer and membership removal authorization;
- settings realm/scope/security floor; dictionary/navigation removal and overrides;
- credential/setting/channel unique keys;
- file size limit, cleanup and object scope;
- audit idempotency and route audit persistence.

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

- Admin/Portal realm and key isolation; no Portal HTTP access;
- Admin operations require `operations.*` and system scope; audit is written;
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
- Prefer focused regression tests over broad snapshots.
- Do not weaken an existing assertion to make a change pass.
- Do not claim a live-database or browser flow was verified without evidence.
- Update the implementation matrix and test counts when the suite changes.

## Browser acceptance for realm and permission changes

Use the browser skill selected for the task. Start Admin and Portal against isolated
test data. With browser sessions, check login, visible navigation, page loading and
at least one real data action per changed feature. Test both a permitted actor and a
limited actor against the backing API rather than inferring authorization from a
hidden menu. Check anonymous, cross-realm and cross-tenant requests, plus cookie CSRF
on a write. Record which pages, actors and status codes were exercised and any
database dialects that were skipped.
