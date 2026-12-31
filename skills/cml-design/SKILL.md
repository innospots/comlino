---
name: cml-design
description: 'Use before implementation for feature/API/data/auth/page/extension design: scope, contracts, access matrix, tenancy, failure paths, migrations and test plan.'
---

# Comlino Design

Read [cml-check](../cml-check/SKILL.md) first, then
[standards](../cml-check/references/standards.md),
[code standards](../cml-check/references/code-standards.md),
[integration standards](../cml-check/references/integration-standards.md),
[status code standards](../cml-check/references/status-codes.md),
[testing](../cml-check/references/testing.md) and
[database schema version management](../cml-check/references/database-schema.md).
Design must fit the current source
contracts; do not invent APIs from documentation alone.

## When to use

Use for a new feature, cross-module change, API/data model, permission model, page flow,
extension, or refactor where implementation choices need review before coding.

## Design outputs

A design should state, as applicable:

1. **Scope and boundary** — which function/module owns it; what is explicitly out.
2. **Compatibility** — public contracts, versioning, migration impact.
3. **API contract** — id/method/path, access policy, schemas, result/error envelope,
   `summary`/`tags`, `successStatus` and OpenAPI visibility.
4. **Auth and tenancy** — principal type, resource/scope, tenant/workspace/project
   boundary, route `dataScope` requirement, session-backed data scope (authoritative
   server session + mirrored cookies, never URL query), ownership verification handler,
   cross-tenant ID handling and system-access audit.
5. **Data model** — entities, keys/indexes, inherited data-scope level and repository
   choice (`DataRepository` vs `globalRepository`, explicit system access), protected
   fields, transactions, soft delete, concurrency, DDL/migration (including next
   `schemaVersion`, `breaking` flag, backfill/rollback and dialect parity), plus the
   feature-first file layout and layer responsibilities (name the capability-split
   services/repositories and endpoint aggregators; never design one god service).
6. **Page/UI flow** — page id/path, access (`public` / resource / omitted-private),
   sitemap/navigation, dataSources and independent API checks. State the page structure:
   first-level `PageHeader` without breadcrumb, detail back button, and inline-link table
   actions.
7. **Extension/package impact** — core/portal/admin package split, manifests, contribution,
   component, frontend target, migrations, artifact/lock/plan/apply. Resource catalogs use
   `resource-catalog.yaml` with `catalogId`, domains, functional modules and localized
   `view` / `operation` entries.
8. **Failure paths** — validation, authorization failure, rollback, cleanup, retry.
9. **Security** — secrets, tokens, logging, audit, fail-closed behavior.
10. **Bootstrap/release** — optional `config/bootstrap/{roles,users}.yaml`, role `resources`,
    admin system vs portal tenant scope, per-realm release/service scripts.
11. **Code layout** — feature name, `domain/{entity,model,request,vo,mapper,store}`
    files, capability-split repository/service files (split by capability/aggregate, not
    one god service), one endpoint per file with sub-resource aggregators, client/page
    feature folders; new files must fit the minimal-module limits in
    [code standards §3.1](../cml-check/references/code-standards.md#31-minimal-module-granularity).
12. **Status codes** — feature namespace, error rules, HTTP mapping, message keys and
    reuse of framework codes.
13. **Test plan** — positive + negative/isolation/dialect tests, commands.

## Required rules

- Feature folders own their Cordis wiring. Shared packages own domain/services; each realm owns endpoints, request schemas and its resource catalog.
- One endpoint file registers one route; model/VO/request/constants are separate files.
- Minimal module granularity: one implementation class per file; split services,
  repositories and endpoint aggregators by business capability/aggregate (no single god
  service); keep new files within the limits in code-standards §3.1 (≤300 lines, ≤50-line
  functions, ≤15 methods per class) and avoid `utils.ts`/`helpers.ts`/`common.ts` dumps.
- Tenant remains the isolation boundary; no parallel grant-group layer.
- Data scope is session-backed for browser sessions; cookies are mirrors and URL query
  scope parameters are ignored. Portal with no selection resolves `none` (fail closed).
  Tenant/workspace/project routes declare `dataScope` and use `ScopeAccessHandler`;
  global-only routes declare `{ require: 'none', reason }`.
- Entity inheritance determines scope columns and filtering; use `DataRepository` with a
  branded `VerifiedDataScope` or `globalRepository` with explicit filters. Cross-tenant
  jobs use audited `runAsSystem(reason)`.
- `authenticated` means login only. Resource/permission requires `resource` access.
- Missing Pactor page `access` is authenticated/private; explicit page `authenticated`
  is not implemented.
- Admin and Portal are separate identity realms/processes; no token/HTTP sharing.
- Email/SMS verification is event-driven: publish `identity.otp.send` via `domainEvents`
  with an external listener; never embed SMTP/SMS in core. Design OTP purpose/channel/target
  isolation, expiry/cooldown/attempt locking, one-time consume and anti-enumeration, and
  state whether `security.otp.enabled` gates registration/contact binding (password reset
  always requires a code).
- Extension `apply` never migrates, activates or restarts.
- Production schema changes are migrations, not startup `createSchema`. Default
  Console/Portal schema changes append a dated three-dialect version under
  `schemas/database/versions/`, regenerate `schemas/database/latest/` only through the
  generator, and sync CLI templates; published versions are immutable.
- Resource codes use `<extension>.<entity>:<action>`, matching endpoint/page scope and
  declared once by the owning package; bootstrap roles use flat `resources`.
- Keep designs minimal: no speculative abstraction, duplicate domain or package skill.

## Workflow

```text
problem -> existing contracts/source -> boundary -> contracts -> failure/test plan
  -> design review -> cml-dev implementation
```

## Checklist

- [ ] Code layout names capability-split services/repositories and endpoint aggregators;
      new files fit the minimal-module granularity limits (code-standards §3.1).
- [ ] Scope and out-of-scope are explicit.
- [ ] Access matrix and tenant rules are complete.
- [ ] Data keys/migrations/transactions and schema-version impact are specified.
- [ ] Page access and dataSource authorization are consistent.
- [ ] Extension lifecycle boundaries are respected.
- [ ] Failure, rollback, cleanup and audit are designed (OTP: no plaintext in logs/audit,
      one-time consume and cross-realm/purpose isolation).
- [ ] Test plan covers rejection/isolation paths.
- [ ] Docs/README/schema updates are included.
