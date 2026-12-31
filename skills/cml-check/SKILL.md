---
name: cml-check
description: Use when checking or reviewing Comlino design/dev/scaffold/page work. Owns canonical standards and produces evidence-based findings with file/line references.
---

# Comlino Check

Use this skill for a framework audit, code review or pre-merge verification.
The goal is an evidence-based answer to: **what is correct, what is missing, what can fail,
and what should be fixed next?**

Do not start from generic best practices. Start from Comlino's contracts and the actual
current code.

## Inputs to establish

Before reviewing, identify:

- functional scope: API, auth/tenancy, domain/data, web pages, extensions, security, app bootstrap, scaffolding or integration;
- change intent: new feature, bugfix, refactor, security fix or release check;
- target and runtime context: admin/portal/standalone, database dialect, extension target;
- whether the user wants **review only** or **review + fix**.

If the scope is broad, split it by module and record a checklist per package.

## Workflow

### 1. Load the relevant standards

Always read [standards](references/standards.md),
[code standards](references/code-standards.md),
[integration standards](references/integration-standards.md),
[status code standards](references/status-codes.md),
[testing](references/testing.md) and the [review checklist](references/review-checklist.md).
Then load the references used by the functional skill under review:

- API: [service](references/service.md), [console](references/console.md), [integration standards](references/integration-standards.md)
- auth/tenancy: [console](references/console.md), [service](references/service.md)
- domain/data: [base](references/base.md), [core](references/core.md), [console](references/console.md), [code standards](references/code-standards.md), [database schema versioning](references/database-schema.md)
- web/pages: [web](references/web.md), [code standards](references/code-standards.md)
- extensions: [extensions](references/extensions.md)
- security: [core](references/core.md), [console](references/console.md)
- app composition: [admin](references/admin.md), [portal](references/portal.md), [integration standards](references/integration-standards.md)
- scaffolding/CLI: [cli](references/cli.md), [database schema versioning](references/database-schema.md)
- indexes: [module reference index](references/README.md), [development guides](references/development.md)

Other functional skills live beside this skill and link back here; do not duplicate
conflicting standards in them.

### 2. Establish the baseline

Run the narrowest commands first, then the full gate when appropriate:

```bash
pnpm typecheck
pnpm vitest run packages/<module>/test
pnpm test
pnpm build
pnpm schema:test
pnpm lint:arch
```

For extension integration also consider:

```bash
pnpm vitest run tests/plugin-integration.test.ts
```

Architecture checks (including SCOPE001/002/004/005/006 data-scope checks) are in
`comlino check` via `pnpm lint:arch`.

For live DB changes:

```bash
COMLINO_TEST_MYSQL_URL=... COMLINO_TEST_POSTGRES_URL=... pnpm test
```

For realm, HTTP or UI changes, also apply [browser acceptance](references/testing.md#browser-acceptance-for-realm-and-permission-changes). Record exactly what was run and what was skipped. A green happy-path suite is not a
completeness proof.

### 3. Inspect code and tests

For each changed or suspicious path:

- locate the public entry and every caller;
- check validation at trust boundaries;
- check error and failure paths, not just success;
- check rollback/cleanup and resource disposal;
- check tenant/scope isolation, authorization and secret handling;
- check dialect differences and concurrency;
- check minimal-module granularity on new/touched files: file/class/function size limits,
  one implementation class per file, capability-split services/repositories, endpoint
  aggregators and helper dumping files ([code standards §3.1](references/code-standards.md#31-minimal-module-granularity));
- compare tests with the claimed behavior.

Useful searches:

```bash
rg "TODO|FIXME|catch \{|as never|as any|return undefined" packages/<module>/src
rg "<symbol>" packages/<module>/src packages/<module>/test
```

### 4. Use the phase/function guidance

- [design](../cml-design/SKILL.md)
- [dev](../cml-dev/SKILL.md)
- [scaffold](../cml-scaffold/SKILL.md)
- [page](../cml-page/SKILL.md)

### 5. Verify suspected defects

Do not report a bug from a surface read when a small reproduction is cheap.
Prefer a temporary script or a focused test that proves the behavior. If a live service
is unavailable, say so and distinguish "confirmed by code" from "needs environment".

### 6. Classify findings

Use severity by impact, not by aesthetics:

- **P0**: data loss, authorization bypass, secret exposure, startup/upgrade impossible,
  migration corruption, or a production deploy chain that cannot complete.
- **P1**: incorrect lifecycle/state, missing required validation, cross-tenant risk,
  broken lock/plan semantics, unhandled failure path with operational impact.
- **P2**: hardening, diagnostics, docs/API mismatch, performance or portability issue.
- **P3**: style/naming/comment/documentation cleanup.

Separate **confirmed defects** from **design questions** and **verification gaps**.

### 7. Report

Use this exact structure unless the user asks for another format:

```markdown
## Conclusion
One short paragraph: production-readiness and highest-risk area.

## Evidence
Commands run, tests passed/skipped, reproductions performed.

## Findings
### P0/P1/P2/P3 — short title
- Location: file:line
- Behavior:
- Impact:
- Suggested fix:
- Test gap:

## What is already sound
Brief list of verified positives.

## Recommended next batch
Ordered 1–3 actions.
```

Every finding must include a path and line when available. Do not call something a bug
without stating the trigger and consequence. If a finding is inferred, label it.

## Review invariants

Always check:

- business code is feature-first; server layers are `<feature>/{domain,repository,service,endpoint}`;
- one endpoint file registers one route; model/request/VO/mapper/constants are separate files;
- minimal-module granularity holds: one implementation class per file; services and
  repositories are split by capability/aggregate (no god service/repository); endpoint
  aggregators only list registrations; new/touched files stay within the §3.1 limits
  (≤300 lines, ≤50-line functions, ≤15 methods per class) with no helper dumping files;
- core has no endpoint/client/pages; realm packages do not import each other;
- client/page feature directories exist and `src/client/index.tsx` only aggregates;
- comments explain invariants/why and are not stale;
- access policy is explicit; `authenticated` has no resource/tenant authorization;
- missing Pactor page `access` is private; explicit page `authenticated` does not exist;
- references and tests are updated when a public behavior changes;
- base remains pure and runtime-free;
- core is technical-only and has no business-domain imports;
- scoped routes declare `dataScope`; browser data scope is session-backed and URL query
  scope is ignored; `DataRepository`/legacy scoped repositories enforce entity-derived
  scope + caller filters, while global tables use explicit filters;
- security operations fail closed and never expose plaintext secrets;
- migrations are separate, immutable and dialect-aware; default schema changes update
  `latest/` only through the generator and append a dated three-dialect version with
  manifest checksums and synced `versions/index.json`, never editing history;
- extension lock dependencies are exact versions and apply recomputes the lock;
- `loadDeployment` uses `verifyLock: true` in production entry points;
- extension targets and frontend module targets agree;
- scheduler/storage/subscriptions clean up and bound their waits;
- tests cover the failure paths the change introduces.

## If fixing while checking

- Keep review and repair separate in the report.
- Write a failing regression test first when behavior is testable.
- Make the smallest fix that preserves public contracts.
- Re-run the full gate and report the exact commands.
- Do not hide a pre-existing failure by weakening a test or skipping an assertion.
- Do not commit unrelated UI/Console worktree changes.

## Do not

- Do not invent API shapes that are not in source.
- Do not treat docs as more authoritative than current code; report the conflict instead.
- Do not report hypotheticals as confirmed defects.
- Do not use "looks good" as a completeness claim.
- Do not add a live-database finding as verified when the suite was skipped.
