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
  single service until a real use case boundary or capability split appears.
- Split by business capability first. Do not create global `handlers/`, `loaders/` or
  `managers/` buckets.
- Keep a feature's single service only for simple, cohesive CRUD that stays within the
  limits in §3.1. When a feature owns multiple capabilities or exceeds those limits,
  split it into capability services (`<capability>.service.ts`) and aggregate/query
  repositories, not one god service/repository per feature.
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
| Repository | `<Capability>Repository` (aggregate or realm variant); query repos `<Capability>QueryRepository` | `ContactRepository`, `PreferenceAdminRepository`, `ContactQueryRepository` |
| Service | `<Capability>Service` (feature/aggregate or narrower capability, realm variant suffix) | `ContactService`, `PasswordResetService`, `PreferenceAdminService` |
| Handler | `<Action><Feature>Handler` | `CreateNoteHandler` → `create-note.handler.ts` |
| Loader | `<Action><Feature>Loader` | `ListNotesLoader` → `list-notes.loader.ts` |
| Manager | `<Policy><Feature>Manager` | `NoteAccessManager` → `note-access.manager.ts` |
| Status codes | `<Feature>Codes` in `<feature>.status.ts` | `NoteCodes`, `WORKSPACE_NOTE.TITLE_REQUIRED` |
| Mapper | `to<Feature>Vo`, `to<Feature>Model` | `toContactVo` |
| Endpoint function | `register<Action><Feature>Endpoint` | `registerReadContactEndpoint` |
| Endpoint file | `<action>-<feature>.endpoint.ts` | `read-contact.endpoint.ts` |
| Schema file | `<action>-<feature>.schema.ts` | `update-contact.schema.ts` |
| Aggregator | `register-<feature>-endpoints.ts`; split by sub-resource into `register-<subresource>-endpoints.ts` | `register-contact-endpoints.ts` |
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
- One implementation class per file for code: never put multiple Service, Repository,
  Endpoint, handler/loader/manager or component implementations in one file, and do not
  pile unrelated definitions into one file. See §3.1 for granularity limits and splitting
  rules.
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

### 3.1 Minimal module granularity

**One file owns one clear responsibility.** Split by responsibility first; size limits are
mandatory split triggers, not style suggestions. Never pile many implementation classes,
definitions or methods into one source file, and never keep one god
Service/Repository/Endpoint file per feature.

Limits apply to business source files (excludes migration SQL, generated code and
fixtures/snapshot data; split test files by scenario when large, without a hard line
limit):

| Dimension | Recommended | Hard limit (must split above) | Notes |
|---|---|---|---|
| File lines | ≤ 200 | > 300 | blank/comment lines count; split by responsibility above 300 |
| Implementation classes per file | 1 | > 1 | never put multiple Service/Repository/Endpoint/component implementations in one file; closely related small types may share the primary type's file |
| Method/function lines | ≤ 30 | > 50 | extract private step methods or domain pure functions; keep the main flow readable |
| Methods per class | ≤ 10 | > 15 | too many responsibilities: split into capability classes/services |
| Cyclomatic complexity / nesting depth | ≤ 8 / ≤ 3 | > 15 / > 4 | early returns, extract policy/domain functions; no deep nested `if`/`for` |
| Parameters | ≤ 3 | > 5 | use a Command/Query/Options object |

Splitting rules:

- **Service — split by business capability/use case.** A single `<feature>.service.ts` is
  allowed only for simple, cohesive CRUD within the limits above. Once a feature owns
  multiple capabilities or crosses a limit, split into several
  `<capability>.service.ts` files (for example identity splits into `identity.service.ts`,
  `identity-registration.service.ts`, `otp.service.ts`, `password-reset.service.ts` and
  `contact-binding.service.ts`). One service class per file; inject collaborators through
  the constructor, never construct another service with `new`; do not create one service
  per method mechanically.
- **Repository — split by aggregate/query responsibility.** One
  `<feature>.repository.ts` (or `<aggregate>.repository.ts`) per aggregate owns base
  reads/writes by id/unique key. Complex read queries, statistics and cross-table lists go
  to separate `<capability>QueryRepository` / `<capability>StatsRepository` files or
  `repository/queries/<name>.query.ts`; query-condition builders live in separate
  `*.query.ts` helpers; never stuff dozens of query methods into one Repository.
- **Endpoint — one route per file, boundary only.** Each
  `<action>-<feature>.endpoint.ts` registers exactly one route; its handler only unwraps
  the request, delegates to a service/handler/loader and maps model to VO — no business
  branches, SQL or ORM. `register-<feature>-endpoints.ts` only lists registrations; when
  the endpoint count grows, split it by sub-resource into multiple
  `register-<subresource>-endpoints.ts` files. Aggregators never contain handler/schema
  details; request/response schemas and request/VO definitions stay in separate files.
- **Definitions — one topic per file.** Entity, model, request, VO, mapper, status codes and
  constants are separate files as specified in §4; do not pile multiple entities or
  unrelated DTOs into one file. Small enums/literals belonging to the same topic may stay
  with their primary type.
- **No helper dumping files.** Never add `utils.ts`, `helpers.ts` or `common.ts`. Name
  helpers by their domain and place them in the owning feature (for example
  `<feature>.policy.ts`, `<purpose>.helper.ts`); promote to `shared/` only when two or
  more features need them.
- **Do not sacrifice cohesion for line counts.** Do not create meaningless one-line
  wrappers or over-abstractions to satisfy a limit; split by reason to change/business
  capability and keep extracted files independently testable.
- **New and touched code.** Existing oversized files need not be rewritten all at once,
  but a touched file must be split or at least must not grow; new files meet the limits
  from day one; extracted type/constant/pure-function files follow the same review rules.
- **Enforcement.** Review applies these limits to every new/touched file. When an ESLint
  gate is configured, use `max-lines` (300), `max-lines-per-function` (50),
  `max-classes-per-file` (1, type files excluded), `max-depth` (4), `complexity` (15) and
  `max-params` (5). `pnpm lint:arch` covers architecture/data-scope checks and does not
  replace granularity review.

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

- Location: `<feature>/repository/<capability>.repository.ts` (`<feature>.repository.ts`
  when a single aggregate repository is enough). One repository class per file; split by
  aggregate/query responsibility per §3.1 (`<capability>QueryRepository`,
  `repository/queries/<name>.query.ts`), never one god repository with dozens of query
  methods.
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

- Location: `<feature>/service/<capability>.service.ts` (`<feature>.service.ts` only when
  one cohesive service stays within §3.1 limits). Split multi-capability features into
  several capability services (one service class per file), inject repositories/other
  services through the constructor, and do not split one service per method mechanically.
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
  call only the aggregator. The aggregator only lists registrations — split it by
  sub-resource into `register-<subresource>-endpoints.ts` files when the endpoint count
  grows, and keep handler/schema details out of it.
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
  the feature; `index.ts` re-exports feature client API. Keep components within §3.1
  limits: split large components into child components/hooks/pure helpers by
  responsibility instead of growing one file, and do not add util/helper dumping files.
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
- [ ] Minimal module granularity (code-standards §3.1): new/touched files stay within limits
      (≤300 lines, ≤50-line functions, ≤15 methods per class, one implementation class per
      file); oversized files were split by responsibility, not grown.
- [ ] No god Service/Repository/Endpoint aggregator: services and repositories are split by
      capability/aggregate; endpoint aggregators only list registrations and split by
      sub-resource when large; no `utils.ts`/`helpers.ts`/`common.ts` dumping files.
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
