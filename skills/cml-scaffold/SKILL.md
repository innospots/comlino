---
name: cml-scaffold
description: Use for scaffolding and generators: create app, generate extension/domain, CLI templates, local dev/build/start/db helpers and exit behavior.
---

# Comlino Scaffold

Read [cml-check](../cml-check/SKILL.md), then
[standards](../cml-check/references/standards.md) and
[testing](../cml-check/references/testing.md). CLI-specific constraints are in
[cli](../cml-check/references/cli.md).

## Rules

- Scaffolding is orchestration, not a second runtime.
- Validate names, profiles, targets, drivers, dialects, formats, paths and extension IDs.
- Discover workspace root before nested app package.json.
- Generated app must have coherent appId/profile/dependencies/runtime/config/YAML/tests.
- Use valid published dependency versions in generated projects, not workspace-only refs.
- Generated extensions preserve dotted IDs and include manifest/package/tsconfig/source/
  migrations/config/test.
- Generated domain skeletons use correct entity base, repository base and `idField`.
- `prod` rejects unsigned installs and dev-only local links.
- CLI wrappers keep `CliError` in commands; no circular bin/commands runtime dependency.
- Remove dead commands, unused dependencies and nonexistent template/package paths.
- `--json` keeps stdout machine-readable; errors use stderr and stable exit codes.
- Recommended project shape: `apps/<realm>` shells + `packages/<domain>-{core,portal,admin}`.
  Current `create/generate` still emits `modules/*`; document this gap instead of claiming
  package templates already exist.
- Generated apps may include optional `config/bootstrap/{roles,users}.yaml`; never generate
  weak default passwords for production.
- Release scripts should produce per-realm tgz plus `scripts/service.sh` and `service.mjs`;
  service wrapper uses POSIX sh and delegates PID/health handling to Node.
- Multi-realm extension state is per realm (`extensions.<realm>.yaml/.lock.yaml`); CLI
  `extension install|plan --target admin|portal` selects the matching app config.

## Workflow

```bash
pnpm vitest run packages/cli/test
pnpm typecheck
pnpm build
pnpm test
```

## Checklist

- [ ] Generated app/extension/domain files compile and are self-consistent.
- [ ] Root discovery works from nested apps.
- [ ] Enum/path/dialect/target inputs are validated.
- [ ] Extension lifecycle respects immutable/signed/prod rules.
- [ ] DB/child process cleanup is correct.
- [ ] CLI README defaults and commands match implementation.
