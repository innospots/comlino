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
- `create` generates a coherent app: correct appId, profiles, dependencies, runtime
  entry, YAML, tests and production schema/security flags.
- `generate extension` preserves fully qualified IDs, writes manifest, package metadata,
  tsconfig, contribution/component, migrations, config and a runnable test skeleton.
- `generate domain` generates matching entity/repository/contract/index skeletons for
  tenant/workspace/project/system scopes, including the correct ID field and base
  repository.
- `db migrate` handles schema/migration boundaries and closes ORM resources on failure;
  production auto-create behavior is explicit and documented.
- Extension commands use immutable artifacts; `prod` rejects unsigned installs and
  development local links. `apply` never migrates/activates/restarts.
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
- [ ] Production extension paths require signed/immutable artifacts.
- [ ] DB and child-process resources are closed.
- [ ] README commands, defaults and current boundaries match code.
