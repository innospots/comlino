# Comlino Review Checklist

Use this with [standards.md](standards.md), [code-standards.md](code-standards.md),
[integration-standards.md](integration-standards.md) and [testing.md](testing.md) as a
coverage checklist, not a substitute for reading the code.

## Code structure and naming

- business code is feature-first; shared domain/services and realm endpoint adapters follow the code standard;
- entity/model/request/VO/mapper/store/constants are separate files;
- one implementation class per file; services and repositories are split by
  capability/aggregate (no god service/repository); endpoint aggregators only list
  registrations and split by sub-resource when large;
- new/touched files meet the minimal-module limits (≤300 lines, ≤50-line functions,
  ≤15 methods per class, shallow nesting); no `utils.ts`/`helpers.ts`/`common.ts` dumping
  files;
- one endpoint file registers exactly one route and uses `ApiRegistry`;
- services return domain models; endpoint maps model to VO;
- `index.ts` only re-exports; no global endpoint/component/page buckets;
- client and pages are grouped by feature; client has no server/Node imports;
- names follow the code standard; no dead code/empty dirs/magic literals;
- comments state invariants/why and match current behavior;
- first-level pages use `PageHeader` without a breadcrumb; detail pages use back button then `PageHeader`;
- table actions are inline links in a right-side `fitContent`/`align: center` column;
- resource catalogs use `resource-catalog.yaml` with `catalogId`, domains, modules and localized view/operation entries.

## Access and authorization

- API access is explicit (`public` / `authenticated` / `resource` / `service` / `internal`);
- `authenticated` does not create `AuthorizationContext` or prove tenant membership;
- resource routes check the branded context, resource and scope;
- scoped data routes declare `dataScope`; `ScopeAccessHandler` verifies ownership and
  issues a branded `VerifiedDataScope` before IAM/authorization; global routes declare
  `{ require: 'none', reason }`; public routes cannot require data scope;
- browser data scope is session-backed (session scope authoritative, cookies mirrored,
  URL query ignored); Portal no-selection resolves `none`; stale cookies resync;
  `security.scopeHeaders: 'service-only'` behavior is respected;
- Pactor page access is `public`, `resource`, or omitted (private/authenticated);
- explicit page `authenticated` is not implemented;
- `pageResources` union/tightening semantics are tested; menus never authorize;
- cross-tenant target IDs are rejected with no side effect.

## Base

- pure contracts: no Cordis/ORM/Node/HTTP/React;
- status codes via `defineCodes()`, stable code/message keys;
- errors normalize safely and do not expose internals;
- Result/PageResult envelopes unchanged;
- pagination rejects unknown sorts and handles stable tie-breakers;
- Scope containment and tenant boundary documented correctly;
- Predicate input bounded and parameterized, never raw SQL;
- identity/authorization context cannot be forged;
- public exports deliberate;
- tests cover edge and failure cases.

## Core

### Runtime

- feature-local component factories with unique IDs, truthful `provides` and complete `inject`;
- HTTP waits for its realm endpoint component to complete registration;
- async `apply` awaited; cleanup functions return;
- target filtering and contribution freeze;
- duplicate providers/cycles fail startup;
- drain hooks, reverse disposal and log flush;
- context phase is live, not cached;
- frozen registry path works.

### Config

- profile merge and env expansion;
- unknown keys and plaintext secrets rejected;
- test/prod SQLite guard;
- production cookie/HMR/CORS guards;
- `security.cookie.names` overrides resolve distinct valid names with defaults preserved;
  session/CSRF/scope parsing, runtime-config response and client helpers agree;
- `dataDir` and config paths resolved consistently;
- unsupported security providers fail with a clear message.

### Database

- entity inheritance drives data scope; `DataRepository` filters/creates with a branded
  `VerifiedDataScope`, global tables use `globalRepository()` plus explicit filters;
- caller filters AND entity scope, never OR around it;
- create/update field whitelists and protected fields; scope fields are server-assigned
  and rejected in request bodies;
- raw `db.em()`/`db.raw` and empty-boundary tenant queries absent; explicit system access
  uses `runAsSystem({ reason, actor })` with audit;
- entity base/idPrefix/power-of-two lengths;
- optimistic locking and soft delete;
- no silent class-name dedupe;
- default Console/Portal schema follows [database schema versioning](database-schema.md):
  `latest/` is generated only and matches the CLI template including `manifest.json`;
  `versions/` dated directories are immutable with all three dialects, contiguous
  `schemaVersion`, manifest checksums matching `versions/index.json`, and a `latest`
  version agreement;
- session entity scope columns and the dated session-scope upgrade
  (`2026-12-15_01-session-scope/<dialect>/upgrade.sql`) are present when session schema
  changes;
- existing-db upgrades apply pending dated versions once after backup, never `latest/` on
  an existing database; breaking/authorization-affecting changes are documented;
- extension migrations stay under package `migrations/{sqlite,mysql,postgresql}/` with
  shared logical ids; migration lock acquired before history;
- checksums immutable; MySQL DIRTY not retried;
- PostgreSQL dollar-quoted SQL;
- dialect tests.

### Security

- AES-GCM AAD fields correct;
- key rotation decrypts old and writes new;
- digest/token verification accepts previous keys for bounded window;
- Secret store/rotate/use/describe/delete scope/purpose/field/recordId;
- no plaintext secret in logs/errors/metadata;
- auth keys fail closed when malformed;
- password hashing/rehash behavior;
- masking/redaction not mistaken for authorization.

### Capabilities

- cache namespace/TTL/invalidation bounded;
- storage key/path/symlink/range checks;
- scheduler exact intervals, single-flight, lease, timeout, cancellation, cleanup;
- executor bounded concurrency/retry/cancel;
- event bus error propagation and outbox limits.

## Extensions

### Manifest

- id/version/SemVer range;
- targets, compatibility, databases;
- path traversal/absolute paths;
- package metadata/version;
- frontend module target intersection;
- remote/file URL rejection;
- lifecycle constraints.

### Artifact

- immutable content-addressed paths;
- id/version/digest path validation;
- integrity and optional signature trust policy;
- source provenance;
- atomic staging/commit;
- fail-closed integrity handling;
- diagnostic non-strict list path.

### State/plan/apply

- desired/lock schema validation;
- resolved exact dependency versions;
- optional dependency degradation reported;
- cycle/conflict/compatibility errors;
- no side effects during plan;
- applied migration ids do not cause unrelated MIGRATE;
- frontend replacement triggers rebuild;
- apply recomputes next lock and verifies revision/digest/target;
- no arbitrary caller-supplied lock entries.

### Activation/load

- dependency active check;
- version upgrade requires deactivation;
- lease acquisition/release;
- timeout stays DRAINING;
- mount failure unmounts and records FAILED;
- `loadDeployment({verifyLock:true})` checks version/digest/target/unplanned entries;
- startup does not migrate/activate/rebuild.

## Identity OTP and verification

- `cm_otp` stores only HMAC digests; plaintext codes appear only in `identity.otp.send`
  event payloads, never in logs, audit or error responses;
- OTP lookup/consume/revoke always filters `applicationId + realm + purpose + channel + target`;
  Portal codes cannot pass Admin endpoints and vice versa;
- cooldown, expiry, `maxAttempts` lockout and atomic one-time consume are enforced; failed
  verification attempts persist outside caller transactions;
- `security.otp.enabled` gates registration/contact-binding verification; password reset
  always requires a code; `forgot` is anti-enumerating;
- password reset revokes all sessions and clears `passwordChangeRequired`/credential expiry;
- registration/contact binding succeeds only after consuming the matching code in the same
  transaction; `contactBindingRequired` is informational, not an authorization shortcut.

## Status codes and i18n

- feature codes use a stable namespace/name and the correct HTTP mapping;
- framework codes are reused for auth/scope/not-found/conflict/validation;
- message keys exist in all supported locales;
- codes are registered through contributions;
- no duplicate/reused code with different meaning;
- entity lifecycle values are typed fields, not error codes.

## Integration and OpenAPI

- extension id, Pactor module id, frontend module id and npm package reference agree;
- extension targets and frontend module targets agree;
- resource codes follow `<extension>.<entity>:<action>` and match scope/targets;
- bootstrap roles use flat `resources`, not `grants`;
- each business route declares `summary`, `tags`, access and request schemas;
- `schema.response` is not treated as runtime validation;
- docs are disabled or externally protected in production;
- per-realm extension state/lock is not mixed.

## Cross-cutting

- Admin/Portal isolation: separate realm/auth keys/contexts;
- tenant boundary not bypassed by `system`/`platform`;
- no business code in core; no runtime service in base;
- no extension package imported by core;
- migrations and schema snapshots consistent;
- tests assert behavior rather than mocks only;
- skipped live DB/CI tests clearly reported;
- worktree changes do not overwrite unrelated UI/Console work.
