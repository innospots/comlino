---
name: cml-scaffold
description: 'Use for scaffolding and generators: create app, generate extension/domain, CLI templates, local dev/build/start/db helpers and exit behavior.'
---

# Comlino Scaffold

Read [cml-check](../cml-check/SKILL.md), then
[standards](../cml-check/references/standards.md),
[code standards](../cml-check/references/code-standards.md),
[integration standards](../cml-check/references/integration-standards.md),
[status code standards](../cml-check/references/status-codes.md),
[testing](../cml-check/references/testing.md) and
[database schema version management](../cml-check/references/database-schema.md).
CLI-specific constraints are in [cli](../cml-check/references/cli.md).
For actual CLI output, supported flags and template gaps, read
[scaffold workflow](references/scaffold-workflow.md).

## Rules

- Scaffolding is orchestration, not a second runtime.
- Validate names, profiles, targets, drivers, dialects, formats, paths and extension IDs.
- Discover workspace root before nested app package.json.
- Generated app must have coherent appId/profile/dependencies/runtime/config/YAML/tests.
- Use valid published dependency versions in generated projects, not workspace-only refs.
- Generated app schema templates are copied from `schemas/database/latest/` (including
  `manifest.json`) and include the framework session data-scope columns
  (`tenant_id`/`workspace_id`/`project_id`/`scope_version`); existing databases use dated
  versions under `schemas/database/versions/` (for example
  `2026-12-15_01-session-scope/<dialect>/upgrade.sql`), which are not copied into new
  projects. Never hand-edit `latest/` or CLI templates.
- Generated extensions preserve dotted IDs and include a manifest and package/tsconfig;
  backend variants also include source, migrations, config, a placeholder test and
  `resource-catalog.yaml`. The catalog uses `catalogId` (not `pluginId`), localized
  domain/module/resource names and `view` / `operation` groups for every resource it
  declares. Server code is feature-first under `src/server/<feature>/`:
  `domain/{model,request,vo}`, `mapper/`, `service/`, `endpoint/` (one route per file),
  and a feature-owned `component.ts`; `src/server/component.ts` is the extension entry
  and only composes feature components (one manifest entry per realm, not per feature).
  Server messages live in `resources/i18n/<locale>.json` and are registered with
  `registrar.messages('<extension-id>', './resources/i18n')`.
  Custom client components live under `src/client/<feature>/`, with
  `src/client/index.tsx` aggregating `extensions`.
  Frontend variants include a root-level `pactor.module.json`, `src/pages/sitemap.yaml`
  and pages under `src/pages/`; the manifest references the package itself with the
  extension id, and `pactor module build` emits `dist-module/`. Keep module IDs, package
  names and manifest paths consistent. The four-file contract is documented in
  [docs/extension-package.md](../../docs/extension-package.md); generated or edited
  packages can be inspected with `comlino extension explain <dir>`.
- Generated pages use `PageHeader` first, no first-level breadcrumb, and table actions
  as inline links in a right-side `fitContent`/`align: center` column.
- Generated web apps include `src/server/{app,main,dev}.ts`, `src/web/{main.tsx,App.tsx,http-adapter.ts,env.d.ts}`,
  `vite.config.ts`, client/server tsconfigs and a Pactor login/home layout. `dev` uses
  the app `dev.ts` with Vite middleware; `main` serves the built client.
- Generated apps include `config/application.yaml` (shared defaults),
  `config/application.dev.yaml` (SQLite/HMR/debug) and `config/application.prod.yaml`
  (MySQL from `DB_*`, secure cookie, production web mode). The project also gets
  `database/schema/<dialect>/{ddl,dml}` and `database/schema/manifest.json` copied from
  the CLI templates plus `database/seed/`. Keep `packages/cli/templates/database/` synced
  with `schemas/database/latest/`.
- Generated domain skeletons currently contain entity, repository, status and index only;
  add the missing feature layers and realm-specific endpoints required by the task.
- In completed code, use one primary definition/implementation class per file and one
  endpoint per route. Generated single-service skeletons are only a starting point: split
  services/repositories by business capability when the feature grows or crosses the
  minimal-module limits in [code standards §3.1](../cml-check/references/code-standards.md#31-minimal-module-granularity)
  (≤300 lines per file, ≤50-line functions, ≤15 methods per class); no
  `utils.ts`/`helpers.ts`/`common.ts` dumping files.
- Generate `<feature>/domain/status/<feature>.status.ts` with a feature namespace and
  matching i18n keys when the feature has business rules.
- `prod` rejects unsigned installs and dev-only local links.
- CLI wrappers keep `CliError` in commands; no circular bin/commands runtime dependency.
- Remove dead commands, unused dependencies and nonexistent template/package paths.
- `--json` keeps stdout machine-readable; errors use stderr and stable exit codes.
- Recommended project shape: `apps/<realm>` shells + `packages/<domain>-{core,portal,admin}`.
  `generate extension` currently emits `modules/*` by default; move it under `packages/<domain>-*`
  when the project uses the split-domain layout.
- Generated apps may include optional `config/bootstrap/{roles,users}.yaml`; roles use
  flat `resources`, never `grants`; never generate weak default passwords for production.
- `comlino release` produces per-realm tgz + SHA-256. Production deployment packages add
  vendored runtime dependencies, SBOM/signature and `scripts/service.sh`/`service.mjs`.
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
