# Comlino Examples

Every directory is an independent workspace package with its own config, SQLite data path
and `.env.example`. Run from the repository root with `pnpm --filter <package> dev`.

| Example | Scenario | Entry port |
|---|---|---|
| `minimal` | Cordis-only minimal application | none |
| `admin` | Admin-only operations realm | 8091 |
| `personal-portal` | Personal portal: one auto-provisioned personal tenant per user | 8092 |
| `multi-tenant-portal` | SaaS portal: create/join tenants, workspace + project | 8093 |
| `workspace-portal` | Single fixed tenant with workspace, project disabled | 8094 |
| `project-portal` | Single fixed tenant with workspace + project | 8095 |

## Quick start

```bash
# choose one example
cd examples/personal-portal
cp .env.example .env
# generate base64 keys and set them in .env
pnpm --filter @comlino/example-personal-portal dev
```

`admin` additionally supports controlled bootstrap credentials via
`BOOTSTRAP_ADMIN_USERNAME` / `BOOTSTRAP_ADMIN_PASSWORD`. There is no built-in default
account.

## Difference by scenario

- **Admin**: separate identity realm, operations resources and no Portal HTTP calls.
- **Personal**: `tenantMode: personal`; registration creates a personal tenant/profile;
  tenant creation endpoint is disabled.
- **Multi-tenant**: `tenantMode: multi`; users create tenants, select them with
  `x-comlino-tenant`, and use workspace/project scopes.
- **Workspace**: fixed single tenant with workspace capability; no project routes/tables.
- **Project**: fixed single tenant with workspace **and** project capability; project
  routes require an active workspace.

Examples are intentionally one-realm per directory: Admin and Portal are never started
inside the same example. All examples use `createSchema: true` only when the config
profile is `dev`; production must use the migration job.
