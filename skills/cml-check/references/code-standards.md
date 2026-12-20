# Comlino Code and File Standards

Canonical rules for structuring, naming and writing Comlino business code. These rules
complement [standards.md](standards.md) (security/boundaries) and
[integration-standards.md](integration-standards.md) (wiring/permissions/OpenAPI).

## 1. Feature-first directory structure

Business code is organized by **feature**, then by technical layer. Never group all
endpoints, components or pages into global `endpoints/`, `components/` or `pages/`
buckets.

```text
packages/<package>/src/
├── <feature>/
│   ├── domain/
│   │   ├── constant/        # resource codes, API paths, fixed domain values
│   │   ├── entity/          # ORM entities (core/data package only)
│   │   ├── model/           # realm-neutral domain models
│   │   ├── types/           # domain types and enums
│   │   ├── request/         # HTTP request schemas in the owning realm
│   │   ├── vo/              # transport views (realm package only)
│   │   ├── mapper/          # entity -> model conversions
│   │   ├── status/          # defineCodes namespace for business errors
│   │   └── store/           # optional persistence port
│   ├── component.ts         # feature Cordis wiring, when the feature provides a service
│   ├── repository/          # scoped persistence adapters
│   ├── service/             # aggregate domain rules
│   ├── handler/             # optional write use cases (one operation per file)
│   ├── loader/              # optional read/query use cases
│   ├── manager/             # optional cross-aggregate policy/coordination
│   ├── endpoint/            # realm API adapters; one route per file
│   ├── mapper/              # model -> realm VO conversions
│   └── index.ts             # re-exports only
├── client/
│   ├── <feature>/
│   │   ├── components/      # one React component per file
│   │   ├── models/          # props/view types
│   │   ├── styles.css       # feature styles
│   │   ├── <feature>.messages.ts
│   │   └── index.ts         # feature client exports
│   └── index.tsx            # aggregates features; no business component
└── pages/
    └── <feature>/*.page.yaml
```

Choose layers by ownership:

- Shared Core and Console features own domain, persistence and services. Add a repository
  when it owns a query/scope contract; avoid wrappers around simple ORM calls.
- Admin and Portal each own HTTP endpoints, request schemas and resource catalogs.
  Core/Console services can serve both realms through independent endpoint adapters.
- Realm adapters and bootstraps never import the other realm. Shared Portal persistence
  entities live in Console; Admin operations import those Console entity exports for
  application-scoped, read-only queries through audited system routes.
- `<feature>` is singular, lower-case and kebab-case when multi-word.
- Fullstack extensions use the same feature-first layout. App shells compose presets,
  config, deployment, menus and the Pactor host.

### Sub-feature and use-case decomposition

A feature may be split further **by business capability first**, then by use-case role:

```text
<feature>/
├── <subfeature-a>/{domain,repository,service,handler,loader,manager,endpoint}
├── <subfeature-b>/{domain,repository,service,handler,loader,manager,endpoint}
└── shared/                 # only genuinely shared policy/helpers
```

Use the optional role folders only when the feature is complex enough:

- `handler/` — one write command/use case per file. Validates command input, starts/joins a
  transaction, invokes services/managers, returns a domain model.
- `loader/` — one read/query use case per file. Composes repositories/cache and returns
  models/page results; never writes.
- `manager/` — reusable cross-aggregate policy or coordination used by handlers/loaders.
  It is not a god service and must not contain HTTP/UI code.
- `service/` — aggregate-local domain rules and persistence orchestration.
- `endpoint/` — protocol adapter only; delegates to handler/loader (or service for simple
  CRUD) and maps model to VO.

Rules:

- Do not create `handler/loader/manager` mechanically for simple CRUD; keep the feature's
  single service until a real use case boundary appears.
- Split by business capability first. Do not create global `handlers/`, `loaders/` or
  `managers/` buckets.
- One operation per handler/loader file; no multi-operation `index` files with logic.
- Handlers/loaders may call services/managers/repositories; endpoints never call
  repositories or ORM directly.
- Keep optional npm package boundaries at `<domain>-{core,portal,admin}`. Do not create a
  npm package per handler/loader/manager; if a role must be independently published, use
  `<scope>/<domain>-<feature>-<role>` and document why.

## 2. Naming

| Element | Rule | Example |
|---|---|---|
| Feature directory | singular kebab-case | `contact/`, `workspace-note/` |
| Source file | kebab-case, matches primary export | `contact.repository.ts` |
| Entity class/file | `<Feature>Entity` | `ContactEntity` → `contact.entity.ts` |
| Domain model | `<Feature>Model` | `ContactModel` → `contact.model.ts` |
| Domain request | `<Action><Feature>Request` | `UpdateContactRequest` |
| Transport request | `<Action><Feature>Request` | `CreateNoteRequest` |
| VO | `<Feature>Vo`, page VO `<Feature>PageVo` | `ContactVo`, `AdminPreferencePageVo` |
| Repository | `<Feature>Repository`; realm variant suffix | `ContactRepository`, `PreferenceAdminRepository` |
| Service | `<Feature>Service`; realm variant suffix | `ContactService`, `PreferenceAdminService` |
| Handler | `<Action><Feature>Handler` | `CreateNoteHandler` → `create-note.handler.ts` |
| Loader | `<Action><Feature>Loader` | `ListNotesLoader` → `list-notes.loader.ts` |
| Manager | `<Policy><Feature>Manager` | `NoteAccessManager` → `note-access.manager.ts` |
| Status codes | `<Feature>Codes` in `<feature>.status.ts` | `NoteCodes`, `WORKSPACE_NOTE.TITLE_REQUIRED` |
| Mapper | `to<Feature>Vo`, `to<Feature>Model` | `toContactVo` |
| Endpoint function | `register<Action><Feature>Endpoint` | `registerReadContactEndpoint` |
| Endpoint file | `<action>-<feature>.endpoint.ts` | `read-contact.endpoint.ts` |
| Schema file | `<action>-<feature>.schema.ts` | `update-contact.schema.ts` |
| Aggregator | `register-<feature>-endpoints.ts` | `register-contact-endpoints.ts` |
| Constants | `<FEATURE>_<PURPOSE>` in `<feature>.constants.ts` | `CONTACT_READ`, `CONTACT_API` |
| React component | PascalCase, file kebab-case | `ContactCard` → `contact-card.tsx` |
| Client props/models | `<component>.props.ts`, `<view>.ts` | `contact-card.props.ts` |
| Page | kebab-case `.page.yaml` under feature | `pages/contact/contacts.page.yaml` |
| API route id | `<extension>.<feature>.<action>` | `example.profile.portal.contact.read` |
| Resource code | `<extension>.<entity>:<action>` | `example.profile.contact:read` |
| Extension/Pactor id | dotted lower-case | `example.profile.portal` |
| npm package | scoped `<scope>/<domain>-<realm>` | `@example/profile-portal` |

Rules:

- Classes/interfaces/types use PascalCase; methods/functions/variables use camelCase;
  constants use SCREAMING_SNAKE_CASE.
- Boolean names read as predicates: `isActive`, `canUpdate`, `hasAccess`.
- Do not repeat the layer name in the type name when it adds no meaning
  (`ContactModel`, not `ContactDomainModelInterface`).
- Abbreviations stay consistent (`Vo`, not mix `VO`/`Vo` in identifiers).
- Public API ids, resource codes and extension ids are stable contracts; rename only with
  an explicit compatibility/migration decision.

## 3. File constraints

- One primary export per file: one class, one interface/type, or one feature-level constants
  group. Do not put a class, its request, VO, constants and mapper in one file. Related
  constants of the same feature may share `<feature>.constants.ts`; split by realm when
  their scope/targets differ.
- The file name matches the primary export, converted to kebab-case.
- `index.ts` contains re-exports only: no logic, side effects or default implementations.
- Prefer `export type` for type-only exports. Use `import type` in TypeScript.
- Server code uses NodeNext resolution and explicit `.js` extensions in relative imports.
- Client code is browser-only: no Node APIs, ORM, database or `@comlino/*` imports.
- TSX files that contain JSX import React explicitly (`import React from 'react'`) because
  the current Pactor build uses classic JSX.
- Avoid `any`, `as never`, double casts and type assertions that hide invalid states.
  Boundary input starts as `unknown` and is narrowed/validated.
- No commented-out code. Use a TODO with an owner/issue and a concrete condition.
- No magic string/number duplication: resource codes, API paths, page sizes and enums live
  in named constants or types.
- No empty directories, dead exports or duplicate DTOs.

## 4. Layer standards

### Entity

- Location: `<feature>/domain/entity/<feature>.entity.ts`.
- Extend the narrowest base: `BaseEntity`, `AuditableEntity`, `ApplicationScopedEntity`, `TenantEntity`,
  `WorkspaceEntity`, `ProjectEntity`, plus opt-in soft-delete/version bases.
- Declare a business-named primary key (`contactId`, `noteId`) and override
  `static idPrefix()` with a unique 3-character prefix.
- Use `FIELD_LENGTH` power-of-two lengths; primary/foreign key columns use
  `FIELD_LENGTH.id`.
- Add indexes for tenant/scope columns and real query paths.
- Persistence only: no HTTP, DTOs, permission checks or business workflows.
- Protected/audit/scope fields are populated by trusted context/repository code, never
  from request bodies.
- Schema changes require a new dated three-dialect version under
  `schemas/database/versions/<YYYY-MM-DD>_<NN>-<slug>/` with manifest checksums,
  regenerated `latest/` and synced CLI templates; see
  [database schema version management](database-schema.md).

### Domain model

- Location: `<feature>/domain/model/<feature>.model.ts`.
- Plain immutable interface/type, realm-neutral and transport-neutral.
- Must not contain ORM decorators, entity classes, HTTP status/schema or page fields.
- Represents what the domain service returns; endpoint code maps it to a VO.

### Domain request

- Location: `<feature>/domain/request/<action>-<feature>.request.ts`.
- Describes domain input only; untrusted fields should start as `unknown` until validated.
- HTTP JSON Schema lives in a separate `<action>-<feature>.schema.ts`; do not merge schema
  constants into the interface file.
- Domain services revalidate business rules even when the endpoint schema passed.

### VO (view object)

- Location: `<feature>/domain/vo/<feature>.vo.ts` (realm package).
- Transport-safe response shape only. Never expose entities, ORM metadata, password/secret
  fields or internal tenant/principal data unless explicitly required by that realm.
- Keep stable field names/types; page VOs are separate files.
- Map model → VO in `<feature>/mapper/` using a pure function.

### Mapper

- Pure, synchronous conversion; no I/O, authorization or validation.
- Core: entity → domain model. Realm: domain model → realm VO.
- One mapper file per conversion concern; do not hide business rules in a mapper.

### Repository

- Location: `<feature>/repository/<feature>.repository.ts`.
- Request-level domain data uses the entity's inherited data scope with
  `db.repository(entity, verifiedDataScope, options)`; declare `idField`, field
  whitelists, sort whitelist, soft delete and version as needed. Global entities use
  `db.globalRepository(entity, options)` and apply explicit business filters.
- Scope columns derive from `TenantEntity` / `WorkspaceEntity` / `ProjectEntity`
  inheritance (`ApplicationScopedEntity` adds `applicationId`); never hand-write scope
  conditions or pass a plain `{ level, tenantId }` object as verified. Only a branded
  `VerifiedDataScope` from `ScopeAccessHandler` (or console-internal
  `requireVerifiedScope()`) is accepted by `db.repository()`.
- Scope fields are auto-filled on create and protected from overwrite; caller filters are
  ANDed with entity scope, never ORed around it. Passing scope/tenant fields in request
  data is rejected. Queries return 404 when a row is outside the verified scope.
- Legacy `BaseRepository` / `TenantRepository` / `WorkspaceRepository` /
  `ProjectRepository` remain for `AuthorizationContext` callers and derive fields from
  inheritance; split read/write resources when permissions differ.
- System/startup services and global tables use explicit `boundaryRepository`/`global`
  repositories; cross-scope jobs use `db.runAsSystem({ reason, actor }, fn)`, which
  requires a non-empty reason and audits `SCOPE_SYSTEM_ACCESS`. Request handlers/endpoints
  must not use `runAsSystem`, raw `db.em()`/`db.raw`, or an empty-boundary query for
  tenant data. Repository implementations may use `withEntityManager` internally with
  enforced scope/predicates.
- Return entities to services; do not return HTTP DTOs or perform authorization policy
  decisions beyond repository resource enforcement.
- Admin cross-tenant readers must assert system scope explicitly and stay in core.

### Service

- Location: `<feature>/service/<feature>.service.ts`.
- Owns domain rules, normalization, defaults, transactions and orchestration.
- Receives `AuthorizationContext`; never reads HTTP request objects or registers routes.
- Returns domain models, not entities or VOs.
- Use repositories/stores; do not import Fastify, Pactor, Console or realm endpoint code.
- Multi-step writes are transactional; define rollback and conflict behavior.

### Handler / Loader / Manager

- Location: `<feature>/handler/`, `<feature>/loader/`, `<feature>/manager/` only when the
  feature has real use-case boundaries.
- One public operation per file; no multi-operation classes.
- Handler: write use case + transaction; Loader: read/query use case; Manager: reusable
  cross-aggregate policy used by both.
- They receive `AuthorizationContext`, not HTTP requests; never register routes or import
  Pactor/client code.
- Endpoints delegate to them; simple CRUD may keep using the feature service directly.

### Status codes

- Location: `<feature>/domain/status/<feature>.status.ts`.
- Declare one namespace per feature with `defineCodes`; use `<Feature>Codes`.
- Business rule violations use 422; conflicts 409; missing rows 404; auth/scope errors use
  framework codes.
- Register through contributions and add all locale message keys.
- See [status-codes.md](status-codes.md) for the namespace/HTTP/module matrix.

### Endpoint

- Location: `<feature>/endpoint/<action>-<feature>.endpoint.ts`.
- One file registers exactly one route through `ApiRegistry`; no raw Fastify.
- Each endpoint declares `id`, `method`, `path`, explicit `access`, optional `dataScope`
  when touching tenant/workspace/project data, request schemas, optional audit,
  `summary`/`tags`, and `successStatus` where needed.
- Handler order: scope ownership verification -> resolve authorization -> call service ->
  map model to VO. Keep handlers thin; no SQL, ORM or domain rules.
- Access must match the data scope; `authenticated` is login-only. Resource routes use a
  declared resource and scope. Scoped data routes declare
  `dataScope: { require: 'tenant' | 'workspace' | 'project' }` (optionally
  `workspaceMembership`/`projectMembership`); global-only routes declare
  `{ require: 'none', reason }`. Public routes cannot require data scope, and non-GET/HEAD
  scoped routes must use `resource` access.
- Register all feature endpoints from one `register-<feature>-endpoints.ts`; components
  call only the aggregator.
- Schema constants live in `domain/request/`; shared authorization helpers may live in
  `server/shared/`.

### Constants

- Resource codes, route paths, default page sizes and fixed enum-like values belong in
  `<feature>/domain/constant/`.
- Resource and path constants are contract values; do not duplicate literals in endpoints,
  pages, resources and bootstrap files.
- Each realm declares its own resource identifiers and scope. Admin built-ins use `admin.*`; existing `operations.*` codes are Admin-only. Portal built-ins use their Portal catalog codes.

### Component

- Define a Cordis service or lifecycle concern in its feature's `component.ts`. Keep
  the component ID, `provides`, `inject`, startup and disposal together.
- Root factories return or compose feature components and apply capability selection.
  Keep service construction out of the root factory and domain rules out of `apply`.
- Put independent I/O, protocol serialization and route definition in their owning
  modules. Extract by responsibility when a file owns several unrelated concerns.
- For an HTTP realm, register endpoints through its own component and declare that
  component as a dependency of the listener. The listener prepares and freezes the
  API registry after registration completes.
- Preserve stable component IDs and public imports when moving implementations.

### Resource catalog

- Location: package or extension root `resource-catalog.yaml` (also accepted under
  `resources/` or `META-INF/innos-resources/`).
- `metadata.catalogId` owns the declaration; do not call it `pluginId`.
- Hierarchy is `catalogId -> domain -> module -> resource`; `module` is the
  functional object, `resource` is an existing authorization code.
- Every resource has a localized `displayName`, a `view` or `operation` group,
  and optionally `description` / `orderIndex`.
- A catalog never creates permissions. Every referenced code must already be
  declared through `registrar.resources(...)`; unknown or duplicate codes fail
  startup.
- Built-in Admin/Portal packages ship their own file; extension artifacts load
  theirs through deployment. Applications load package catalogs at startup and
  pass them to the realm preset.

### Client

- Location: `src/client/<feature>/`.
- One component per file; props/view types in `models/`; feature CSS and messages beside
  the feature; `index.ts` re-exports feature client API.
- `src/client/index.tsx` only merges feature exports and messages.
- Client code never imports server, ORM, `@comlino/*` or Node modules.
- Component props mirror the endpoint VO; declare them locally instead of importing server
  types.

### Pages

- Location: `src/pages/<feature>/*.page.yaml`.
- Page ids, sitemap ids and paths are stable; page access is explicit unless intentionally
  private-by-default.
- Page data source URLs and access resources match endpoint contracts exactly.
- Business pages live in packages; apps only declare menus and shell pages.
- A module page requires an app `sitemap.yaml` menu entry to be reachable.
- First-level pages start with `PageHeader`; do not add a breadcrumb to a
  first-level page. Detail pages use a back button followed by `PageHeader`.
- Do not add shell-level top padding below a `Page` component; the page owns its
  spacing so pages start at a consistent position.
- Table action columns use inline text links, not button shapes. The last action
  column stays at the right with `fitContent: true` and `align: center`; action
  cells keep their content centered.

## 5. Comments

- File header: only for non-obvious module contracts, security/lifecycle constraints or
  cross-package invariants. Do not add boilerplate headers to every file.
- Public class/interface/function: one short comment stating purpose and important
  invariant. Add parameter/return details only when they are not obvious from types.
- Explain **why**, not **what**: ordering constraints, fail-closed behavior, trust
  boundaries, compatibility and non-obvious side effects.
- Mark TODOs as `TODO(owner, issue): condition`. Never leave commented-out code.
- Keep comments true. Update/remove them with the code; stale comments are defects.
- Do not use comments to compensate for unclear names or oversized functions.

## 6. Review checklist

- [ ] Feature-first directories; no global `endpoints/`, `components/` or `pages/` bucket.
- [ ] Shared services and realm endpoints follow the layer ownership above.
- [ ] One primary export per file; related constants are grouped by feature, not mixed
      with classes/interfaces; `index.ts` only re-exports.
- [ ] Entity/model/request/VO/mapper/repository/service/endpoint responsibilities are
      separated.
- [ ] One route per endpoint file; all routes go through `ApiRegistry`.
- [ ] Optional handler/loader/manager folders are used only for real use-case boundaries;
      one operation per file.
- [ ] Model → VO mapping happens at the endpoint boundary.
- [ ] Tenant/workspace/project scope is derived from entity inheritance and enforced in
      `DataRepository` (or legacy scoped repositories); global tables filter explicitly.
- [ ] Scoped routes declare `dataScope`; global routes declare a reason; raw EntityManager
      and empty-boundary request queries are absent.
- [ ] Client and pages are grouped by feature; client never imports server code.
- [ ] Relative server imports use `.js`; TSX imports React explicitly.
- [ ] Status codes use a feature namespace, stable message keys and the correct HTTP map.
- [ ] Comments state invariants/why and match current code.
- [ ] No dead code, duplicate contracts or magic literals.
