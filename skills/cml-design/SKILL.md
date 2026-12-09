---
name: cml-design
description: Use before implementation for feature/API/data/auth/page/extension design: scope, contracts, access matrix, tenancy, failure paths, migrations and test plan.
---

# Comlino Design

Read [cml-check](../cml-check/SKILL.md) first, then
[standards](../cml-check/references/standards.md) and
[testing](../cml-check/references/testing.md). Design must fit the current source
contracts; do not invent APIs from documentation alone.

## When to use

Use for a new feature, cross-module change, API/data model, permission model, page flow,
extension, or refactor where implementation choices need review before coding.

## Design outputs

A design should state, as applicable:

1. **Scope and boundary** — which function/module owns it; what is explicitly out.
2. **Compatibility** — public contracts, versioning, migration impact.
3. **API contract** — id/method/path, access policy, schemas, result/error envelope.
4. **Auth and tenancy** — principal type, resource/scope, tenant/workspace/project
   boundary, cross-tenant ID handling.
5. **Data model** — entities, keys/indexes, protected fields, transactions, soft delete,
   concurrency, DDL/migration.
6. **Page/UI flow** — page id/path, access (`public` / resource / omitted-private),
   sitemap/navigation, dataSources and independent API checks.
7. **Extension/package impact** — core/portal/admin package split, manifests, contribution,
   component, frontend target, migrations, artifact/lock/plan/apply.
8. **Failure paths** — validation, authorization failure, rollback, cleanup, retry.
9. **Security** — secrets, tokens, logging, audit, fail-closed behavior.
10. **Bootstrap/release** — optional `config/bootstrap/{roles,users}.yaml`, role `resources`,
    admin system vs portal tenant scope, per-realm release/service scripts.
11. **Test plan** — positive + negative/isolation/dialect tests, commands.

## Required rules

- Tenant remains the isolation boundary; no parallel grant-group layer.
- `authenticated` means login only. Resource/permission requires `resource` access.
- Missing Pactor page `access` is authenticated/private; explicit page `authenticated`
  is not implemented.
- Admin and Portal are separate identity realms/processes; no token/HTTP sharing.
- Extension `apply` never migrates, activates or restarts.
- Production schema changes are migrations, not startup `createSchema`.
- Keep designs minimal: no speculative abstraction, duplicate domain or package skill.

## Workflow

```text
problem -> existing contracts/source -> boundary -> contracts -> failure/test plan
  -> design review -> cml-dev implementation
```

## Checklist

- [ ] Scope and out-of-scope are explicit.
- [ ] Access matrix and tenant rules are complete.
- [ ] Data keys/migrations/transactions are specified.
- [ ] Page access and dataSource authorization are consistent.
- [ ] Extension lifecycle boundaries are respected.
- [ ] Failure, rollback, cleanup and audit are designed.
- [ ] Test plan covers rejection/isolation paths.
- [ ] Docs/README/schema updates are included.
