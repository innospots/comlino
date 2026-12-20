# Scaffold workflow and current output

Use `packages/cli/src/bin.ts --help` and the generator source as the authoritative
CLI contract. From this repository the CLI can be invoked as
`pnpm exec tsx packages/cli/src/bin.ts`; in an installed project use `comlino`.

```bash
comlino create my-app --preset admin-portal --dir ./my-app
comlino generate extension example.customer --type fullstack --dir ./modules/customer
comlino generate domain customer --extension ./modules/customer --scope tenant
comlino extension validate ./modules/customer
```

`create` supports `minimal`, `service`, `console`, `portal`, `admin-portal`.
Extension `--type` is `backend`, `ui` or `fullstack`; the current generator targets
Portal and defaults to `modules/<last-id-segment>`. Domain `--scope` is `tenant`,
`workspace`, `project` or `system`. Check exact flags in `bin.ts` before extending
these examples. Generate in a fresh directory; existing destinations are rejected.

## What generators actually create

- `create` for web presets writes `src/server/{app,main,dev}.ts`, a Pactor host under
  `src/web/`, `vite.config.ts`, client/server tsconfigs, layouts/login/home YAML and
  SQLite dev config. `dev` prefers `dev.ts` and mounts Vite middleware on the API port;
  `build` runs Vite plus server TypeScript; `release` produces per-realm tgz + SHA-256.
  Every app gets `config/application.yaml` plus `dev`/`prod` overlays. The project root
  gets `database/schema/<dialect>/{ddl,dml}` plus `database/schema/manifest.json` from CLI
  templates (an exact copy of `schemas/database/latest/`) and `database/seed/`; framework
  dated upgrade versions under `schemas/database/versions/` are not copied.
- `db migrate` records one framework baseline (create on empty, adopt existing tables)
  and then runs installed extension migrations. `db generate` emits a non-destructive
  schema-diff draft; `db seed` runs app `database/seed/<driver>/*.sql`.
- Extension generation writes `extension.yaml`, package and TypeScript config. Backend
  variants add feature-first server code under `src/server/<feature>/`:
  `domain/{model,request,vo}`, `mapper/`, `service/`, `endpoint/`, a feature-owned
  `component.ts`, plus the `src/server/component.ts` composition root and
  `contributions.ts`, prebuilt placeholder entries, config, migration directories,
  `resources/i18n/{zh-CN,en-US}.json` and a placeholder test. Frontend variants add `src/client/index.tsx`,
  `src/client/<feature>/` (components, models, styles, messages), a package-root
  `pactor.module.json` and YAML pages under `src/pages/`; the manifest references the
  package itself with the extension id. YAML-only modules do not declare a `./client`
  export or `clientEntry`. Add the generated package to the host app dependencies and
  run `pactor module build` before enabling the extension. The four-file contract is
  [docs/extension-package.md](../../../docs/extension-package.md); inspect an edited
  package with `comlino extension explain <dir>`. The stub and placeholder test
  are not a working business feature or evidence of authorization, persistence,
  production packaging or client build correctness.
- Domain generation writes an entity, repository, business status codes and re-export
  index under `src/server/<feature>/`. The repository skeleton uses the compatibility
  scoped repository classes; for request-level features switch to
  `db.repository(Entity, VerifiedDataScope, options)` (or `globalRepository`) and declare
  `dataScope` on realm endpoints. It does **not** generate a complete service,
  realm endpoints, Pactor module, migrations or meaningful tests. Align generated
  resource codes and ID prefix with the actual contribution and domain before use.
- The current generator writes standalone extensions under `modules/*`; when the project
  uses the split-domain layout, move them under
  `packages/<domain>-{core,portal,admin}` and keep the same feature-first `src/server`
  and `src/client` directories.

For installable fullstack work, inspect the real profile example in
`examples/admin-portal/packages/profile-{core,portal,admin}`. Add realm-specific
resources/endpoints, pure contributions, Cordis service providers, database migrations,
page access and host menus as needed. Follow [Cordis extension development](../../cml-dev/references/cordis-extensions.md)
and [frontend modules](../../cml-page/references/frontend-modules.md).
For the feature's public API, service registration and downstream integration, follow
[business component integration](../../cml-dev/references/business-components.md).

## Validation

Build generated TypeScript and any Pactor client module; confirm manifest paths and
IDs refer to the built artifacts, dependencies are installable and the appropriate
realm actually loads them. Replace placeholder tests with meaningful behavior and
permission tests. Run the relevant CLI and integration tests and the project typecheck;
run database migration tests for supported dialects when disposable databases exist.
Keep production migration, artifact installation, plan/apply and restart separate.
