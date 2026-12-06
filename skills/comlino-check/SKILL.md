---
name: comlino-check
description: Use when asked to check, review, audit, verify, validate or assess Comlino package implementations — completeness, missing behavior, correctness, safety, architecture boundaries, regressions, or code standards for @comlino/base, @comlino/core, @comlino/service, @comlino/console, @comlino/web, @comlino/extensions, or their integrations. Produces evidence-based findings with file/line references, not vague summaries.
---

# Comlino Check

Use this skill for a framework audit, code review or pre-merge verification.
The goal is an evidence-based answer to: **what is correct, what is missing, what can fail,
and what should be fixed next?**

Do not start from generic best practices. Start from Comlino's contracts and the actual
current code.

## Inputs to establish

Before reviewing, identify:

- package/module scope: base, core, service, console, web, extensions, or an integration;
- change intent: new feature, bugfix, refactor, security fix or release check;
- target and runtime context: admin/portal/standalone, database dialect, extension target;
- whether the user wants **review only** or **review + fix**.

If the scope is broad, split it by module and record a checklist per package.

## Workflow

### 1. Load the relevant reference

- [base reference](references/base.md)
- [core reference](references/core.md)
- [service reference](references/service.md)
- [console reference](references/console.md)
- [web reference](references/web.md)
- [extensions reference](references/extensions.md)
- [module reference index](references/README.md)
- [module development guides](references/development.md)
- [review checklist](references/review-checklist.md)

Read only the references for the packages under review, plus the integration boundaries.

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

For live DB changes:

```bash
COMLINO_TEST_MYSQL_URL=... COMLINO_TEST_POSTGRES_URL=... pnpm test
```

Record exactly what was run and what was skipped. A green happy-path suite is not a
completeness proof.

### 3. Inspect code and tests

For each changed or suspicious path:

- locate the public entry and every caller;
- check validation at trust boundaries;
- check error and failure paths, not just success;
- check rollback/cleanup and resource disposal;
- check tenant/scope isolation, authorization and secret handling;
- check dialect differences and concurrency;
- compare tests with the claimed behavior.

Useful searches:

```bash
rg "TODO|FIXME|catch \{|as never|as any|return undefined" packages/<module>/src
rg "<symbol>" packages/<module>/src packages/<module>/test
```

### 4. Use the module development guidance

Each module reference contains its development workflow and checklist:

- [base development](references/development.md#base)
- [core development](references/development.md#core)
- [console development](references/development.md#console)
- [extensions development](references/development.md#extensions)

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

- base remains pure and runtime-free;
- core is technical-only and has no business-domain imports;
- tenant-scoped repositories AND scope, row predicate and caller filter;
- security operations fail closed and never expose plaintext secrets;
- migrations are separate, immutable and dialect-aware;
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
