# CLI — Check Reference

## Purpose

`@comlino/cli` orchestrates public package APIs for scaffolding, generation, checks,
database migration orchestration, extension lifecycle and local development. It is not a
second runtime kernel.

## Boundary

- CLI imports public APIs only; never copies runtime/domain implementations.
- Generated applications use published package versions/versions compatible with the
  target application, not invalid workspace-only references.
- `bin/comlino.js` is a thin executable wrapper over the built API.
- Commands validate all trust-boundary inputs: names, profiles, targets, drivers,
  dialects, paths, extension IDs and formats.

## Required behavior

- Root discovery prefers the workspace marker and works from nested app directories.
- `create` generates a coherent app: correct appId, profiles, dependencies, server
  app/main/dev entries, Pactor host client, Vite config, YAML/layouts, tests and production
  schema/security flags.
- `generate extension` preserves fully qualified IDs, writes manifest, package metadata,
  tsconfig, contribution/component, migrations, config and a runnable test skeleton.
- `generate domain` generates matching entity/repository/contract/index skeletons for
  tenant/workspace/project/system scopes, including the correct ID field and base
  repository; generated project schema templates are copied from
  `schemas/database/latest/` (including `manifest.json` and session data-scope columns)
  while dated `schemas/database/versions/` upgrades stay in the framework repository.
- `create` copies the exact latest snapshot into `database/schema/`; keep
  `packages/cli/templates/database/` synced with `schemas/database/latest/` per
  [database schema versioning](database-schema.md).
- `check` validates config/DSL/extension contracts and architecture, including SCOPE001
  (empty-boundary repository), SCOPE002 (raw `db.em()`/`db.raw`), SCOPE004 (reading data
  scope from cookies), SCOPE005 (scoped resource endpoint missing `dataScope`) and
  SCOPE006 (HTTP endpoint calling `runAsSystem()`).
- `db migrate` creates a one-time framework baseline record, then runs extension migrations;
  it closes ORM resources on failure. `db generate` emits a schema-diff draft and `db seed`
  executes application seed SQL.
- Extension install supports local directories/archives, pinned Git refs with host allowlists,
  and npm specs with lifecycle scripts disabled. `prod` rejects unsigned installs and
  development local links. `apply` never migrates/activates/restarts.
- `build` runs Vite client and server TypeScript builds and validates the module fingerprint;
  `release` produces per-realm tgz + SHA-256. Local example deployment packages are written
  to `distribution/` (for example `examples/admin-portal/distribution/*.tgz`) and stay
  git-ignored; never commit packed tarballs.
- `--json` keeps stdout machine-readable; errors go to stderr with stable exit codes.
- Do not leave dead commands, unused dependencies, nonexistent package dirs or stale
  template references.

## Testing

```bash
pnpm vitest run packages/cli/test
pnpm typecheck
pnpm build
pnpm test
```

Must cover generated app correctness, profile/config, extension/domain generation,
invalid input, and extension lifecycle; live DB commands require an environment.

## Review checklist

- [ ] Every command maps to a real public API and validates required inputs.
- [ ] Generated files are internally consistent and use valid version references.
- [ ] Workspace root detection works from nested apps.
- [ ] CLI has no circular bin/commands dependency.
- [ ] `check` rejects scope bypass patterns and scoped routes missing `dataScope`.
- [ ] Production extension paths require signed/immutable artifacts.
- [ ] Generated schema templates include `manifest.json` and match `schemas/database/latest/`.
- [ ] DB and child-process resources are closed.
- [ ] Local example deployment output stays in git-ignored `distribution/`; no packed tgz committed.
- [ ] README commands, defaults and current boundaries match code.
