# @comlino/example-admin-demo

Fullstack Pactor module packaged as an installable Admin extension. It owns three
layers of the same feature:

| Layer | Location | Contents |
|---|---|---|
| DSL pages | `src/pages/` | `overview`, `projects`, `project-detail`, `tenants` |
| Client components | `src/client/` | `DemoProjectBoard`, `DemoProjectDetail`, styles and messages |
| Backend | `src/server/` | resource contribution, component, mock project service and two endpoints |

The backend uses deterministic in-memory fixtures: no entity, no repository and no
migration. It demonstrates the extension contract (service → VO → endpoint) without a
database, and the two endpoints are ordinary `ApiRegistry` routes with explicit
`resource` access at system scope.

## Configuration files

The package is both the Comlino extension artifact and the Pactor frontend module, so
four files must agree. The general contract is documented in
[`docs/extension-package.md`](../../../../docs/extension-package.md).

| File | Purpose in this package | Key values |
|---|---|---|
| `extension.yaml` | Delivery manifest: identity, admin target, backend entries and the frontend module reference | `id: example.admin.demo`; backend `./dist/server/contributions.js` + `./dist/server/component.js`; frontend `id: example.admin.demo`, `package: @comlino/example-admin-demo` |
| `package.json` | npm identity and exports used by the host Vite build | `name` equals the frontend package; `exports['./manifest']`, `exports['./client']`, `exports['./styles.css']`; `build:client` runs `pactor module build` |
| `pactor.module.json` | Pactor build descriptor: route prefix, YAML root, client entry | `id: example.admin.demo`; `basePath: /demo`; `yamlRoot: src/pages`; `clientEntry: src/client/index.tsx` |
| `resource-catalog.yaml` | Resource metadata for the role UI (not authorization) | `catalogId: example.admin.demo`; resources `example.admin.demo.project:list` / `:read` |

Cross-file rules:

- `extension.yaml.frontend.modules[].id` = `pactor.module.json.id` = extension id.
- `extension.yaml.frontend.modules[].package` = `package.json.name`.
- `extension.yaml.version` = `package.json.version` = `resource-catalog.yaml.metadata.version`.
- `pactor.module.json.basePath` is a non-root prefix; `yamlRoot/sitemap` exist.
- A `clientEntry` requires `exports['./client']`; a stylesheet export requires the built CSS.
- Catalog codes must already be declared in `src/server/contributions.ts`.

Inspect the effective configuration and cross-file checks with:

```bash
comlino extension explain packages/demo
comlino extension validate packages/demo
```

## Server and client layout

```text
src/server/
  contributions.ts              # resources + server i18n registration
  component.ts                  # composition root: composes feature components
  shared/request-authorization.ts
  project/                      # one feature
    component.ts                # feature-owned service + endpoint wiring
    domain/model/               # DemoProjectModel / DemoProjectPageModel
    domain/request/             # list query + JSON Schema, detail params + schema
    domain/vo/                  # transport VOs
    domain/types/               # status/priority unions
    mapper/                     # model -> VO
    service/                    # DemoProjectService (mock fixtures)
    endpoint/                   # one route per file + aggregator
resources/i18n/
  zh-CN.json                    # server message catalog
  en-US.json
src/client/
  index.tsx                     # extensions = { components, actions, messages }
  project/
    components/                 # DemoProjectBoard / DemoProjectDetail
    models/                     # client-local VO mirrors
    styles.css
    project.messages.ts         # Pactor module messages (zh-CN / en-US)
    use-translate.ts            # runtime i18n helper
```

`src/pages` owns DSL only; it never imports React or server code. A new feature gets its
own `src/server/<feature>/` and `src/client/<feature>/`, then registers its endpoints in
`src/server/component.ts` and its components in `src/client/index.tsx`.

Page props localize with host expressions such as
`"${t('example.admin.demo.projects.title')}"`; client components use the runtime i18n
context through `useTranslate`. Server messages registered from
`resources/i18n/<locale>.json` are merged by the core i18n service. Do not put author-time
`$i18n` objects into ordinary client props — the client runtime does not resolve them to
a string.

## Pages

| Page | Route | Access | Data source |
|---|---|---|---|
| `overview` | `/demo/overview` | public | — |
| `projects` | `/demo/projects` | `example.admin.demo.project:list` | `GET /api/demo/projects` |
| `project-detail` | `/demo/projects/:projectId` | `example.admin.demo.project:read` | `GET /api/demo/projects/:projectId` |
| `tenants` | `/demo/tenants` | `operations.tenant:list` | `GET /api/operations/tenants` |

`projects` renders the custom `DemoProjectBoard` component with summary tiles, filter
form and pagination. `project-detail` renders `DemoProjectDetail` with the milestone
timeline. Both components read the endpoint VO shape from client-local model types, so
the browser bundle never imports server code.

## Endpoints

```text
GET /api/demo/projects?status=&keyword=&page=1&pageSize=9
GET /api/demo/projects/:projectId
```

Both routes require a resource code and system scope; a missing authorization context
throws before the service runs, and a missing project is `RESOURCE.NOT_FOUND` rather than
an empty success.

## Build and install

```bash
pnpm --filter @comlino/example-admin-demo pack
comlino extension install packages/demo/dist/example.admin.demo-0.1.0.tgz --target admin
comlino extension plan --target admin --out .plan.json
comlino extension apply .plan.json
```

The app menu references:

- `example.admin.demo:overview`
- `example.admin.demo:projects`
- `example.admin.demo:project-detail` (hidden detail route)
- `example.admin.demo:tenants`

Pages, menus and APIs authorize independently: a visible menu is not an API grant, and a
page that opens does not prove its data source is allowed.
