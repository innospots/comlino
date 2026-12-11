# @comlino/example-admin-demo

DSL-only Pactor module packaged as an installable Admin extension.

Pages:

| Page | Access | Data source |
|---|---|---|
| `overview` | public | — |
| `tenants` | `operations.tenant:list` | `/api/operations/tenants` |

The module has no client bundle, no backend component and no migrations. It shows
that a page-only extension can be installed and rendered without editing the app
source.

```bash
pnpm --filter @comlino/example-admin-demo pack
comlino extension install packages/demo/dist/example.admin.demo-0.1.0.tgz --target admin
comlino extension plan --target admin --out .plan.json
comlino extension apply .plan.json
```

The app menu references:

- `example.admin.demo:overview`
- `example.admin.demo:tenants`

`tenants` reads the Admin operations API; page authorization and API authorization
are independent.
