# Comlino Examples

Each runnable server directory is a scenario project with its own config and SQLite data
path; runtime examples that need secrets include `.env.example`. `admin-portal` is an independent workspace; the other examples share the
repository workspace but keep the same `apps/<realm>` + `packages/` shape.

| Example | Scenario | Entry port |
|---|---|---|
| `minimal` | Cordis-only minimal application | none |
| `admin` | Admin-only operations realm | 8100 |
| `admin-portal` | Admin + Portal shells sharing a database; business packages (core/portal/admin) and optional bootstrap/distribution | 8101 / 8102 |
| `multi-tenant-portal` | API-focused multi-tenant portal (no Vite client): create/join tenants, workspace + project | 8103 |
| `workspace-portal` | Single fixed tenant with workspace, project disabled | 8104 |
| `project-portal` | Single fixed tenant with workspace + project | 8105 |

## Quick start

```bash
# choose one example
cd examples/admin-portal
cp .env.example .env
# generate base64 keys and set them in .env
pnpm setup
pnpm dev
```

`admin` supports controlled bootstrap credentials via
`BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD`. There is no built-in default
account. Bootstrap user fixture files are disabled by default; replace their passwords and
set `enabled: true` only for local demos.

## Engineering shape

Each server example follows the shared `apps/<realm>` + `packages/` shape; `multi-tenant-portal` intentionally omits the Vite client.

```text
<example>/
├── apps/<realm>/                  # runtime shell
│   ├── config/application.{dev,prod}.yaml
│   ├── config/bootstrap/          # optional roles/users files
│   ├── src/server/app.ts          # composition root / factory
│   ├── src/server/main.ts         # start, bootstrap, shutdown
│   ├── src/server/yaml/           # shell pages and menus
│   └── test/app.test.ts
├── packages/demo/                 # installable extension: src/<feature>/{domain,repository,service,endpoint}
├── config/extensions.<realm>.yaml + lock
├── data/ extensions/
├── package.json                   # example-level scripts
└── README.md
```

The app shell assembles preset/config/extensions; business code lives in packages.
Server, client and page code are grouped by business feature. Under `src/server/<feature>/`
the fixed layers are `domain`, `repository`, `service`, `endpoint`; each endpoint file
registers one route, and domain model/request/VO/constants files are kept separate.
`admin-portal` is the full multi-realm reference. `workspace-portal` and
`project-portal` show a fullstack extension package: domain entity/repository/service,
scoped API, migrations, Pactor pages, a custom React component, custom CSS and a
packaged image. The remaining scenarios use one realm plus a smaller demo package.

```bash
cd examples/admin
pnpm setup            # build demo package + install extension
pnpm dev              # 8100
# same for multi-tenant-portal (8103), workspace-portal (8104), project-portal (8105)
cd examples/minimal
pnpm dev
```

Tests/typecheck can be run from each example root:

```bash
pnpm test
pnpm typecheck
```

## Difference by scenario

- **Admin**: separate identity realm, operations resources and no Portal HTTP calls.
- **Admin + Portal**: `admin-portal` runs both realm shells against one database with
  separate identity domains; business packages are shared per realm through profile-core, with portal/admin packages kept separate.
- **Personal**: `tenantMode: personal`; registration creates a personal tenant/profile;
  tenant creation endpoint is disabled.
- **Multi-tenant**: `tenantMode: multi`; users create tenants and select one with
  `POST /api/auth/scope`, which persists the selection on the server-side session and
  mirrors it to the configured `multi_tenant` cookie; workspace and project
  selections narrow it further the same way. URL query scope parameters are ignored.
- **Workspace**: fixed single tenant with workspace capability; no project routes/tables.
- **Project**: fixed single tenant with workspace **and** project capability; project
  routes require an active workspace.

Most examples are one-realm per directory. `admin-portal` is the exception: it starts
Admin and Portal together to demonstrate shared modules. All examples use
`createSchema: true` only when the config profile is `dev`; production must use the
migration job.
