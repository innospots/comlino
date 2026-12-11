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
- `db migrate` records one framework baseline (create on empty, adopt existing tables)
  and then runs installed extension migrations. `db generate` emits a non-destructive
  schema-diff draft; `db seed` runs app `database/seed/<driver>/*.sql`.
- Extension generation writes `extension.yaml`, package and TypeScript config. Backend
  variants add contribution/component stubs, prebuilt placeholder entries, config,
  migration directories and a placeholder test. UI variants add a basic YAML module.
  The stub and placeholder test are not a working business feature or evidence of
  authorization, persistence, production packaging or client build correctness.
- Domain generation writes an entity, repository, business status codes and re-export
  index under `src/<feature>/`. It does **not** generate a complete service, realm
  endpoints, Pactor module, migrations or meaningful tests. Align generated resource
  codes and ID prefix with the actual contribution and domain before use.
- The current generator uses `modules/*`, not the recommended separate
  `packages/<domain>-core`, `<domain>-portal` and `<domain>-admin` packages. Choose the
  structure appropriate to the requested deployment and complete missing wiring; do not
  describe these packages as already generated.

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
