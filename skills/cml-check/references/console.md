# @comlino/console — Module Reference

## Purpose

`@comlino/console` owns shared enterprise domains for Admin and Portal:

- identity: users, password credentials, sessions, API keys, login audit;
- IAM: resources, roles, grants, scoped bindings, data/field policies;
- tenant lifecycle: tenants, memberships, invitations, owner transfer, tenant profile;
- organization / workspace / project optional scope modules;
- navigation, dictionaries, settings, operation/security audit and files.

It is a domain and composition package. It does not own Fastify, Pactor rendering or
the application bootstrap. Admin/Portal presets compose it with Service and Web.

## Boundary

```text
base <- core <- service <- console <- admin / portal
```

- Console may import `@comlino/service` for `ApiRegistry`, auth/authorization ports,
  context helpers and validation.
- Console must not import Admin/Portal, Fastify or React/Pactor runtime.
- Console registers routes only through `ApiRegistry`; handlers map transport input to
  services and never contain domain rules.

## Source map (`src/`)

| Area | Entry |
|---|---|
| public exports | `index.ts` |
| capabilities | `capabilities.ts` |
| contributions | `contracts.ts`, `preset.ts` |
| Cordis components | `component.ts` |
| HTTP declarations | `endpoints.ts` |
| identity | `identity/{entities,service}.ts` |
| IAM | `iam/{entities,service}.ts` |
| tenant | `tenant/{entities,initializer,profile-service,service}.ts` |
| organization/workspace/project | `<domain>/{entity,service}.ts` |
| navigation/dictionary/settings | `<domain>/{entity,service}.ts` |
| audit | `audit/{entity,service}.ts` |
| files | `file/{entity,service}.ts` |

## Invariants

### Isolation and identity

- Tenant is the business isolation boundary. Do not add a new `grantGroup` layer.
- Admin and Portal use different identity/role tables and realms, while sharing the
  `applicationId` and the same database schema.
- Tenant-scoped queries carry `applicationId` and/or an explicit tenant/scope filter.
- URL target tenant must equal the authorized request tenant before a tenant mutation.
- Password credentials are unique by `(applicationId, type, identifier)`, not globally.
- Settings rows are unique by `(applicationId, realm, scopeKey, key)` and queries always
  filter the current realm.
- Tenant invitations are consumed only when their tenant exists in the current
  application and is active.

### IAM

- Default deny; explicit DENY wins over ALLOW.
- Portal role, grant and binding management is filtered by the request tenant. Admin roles
  are realm-wide (`tenantId = ''`).
- Binding scope must be inside the selected Portal tenant; otherwise reject.
- Portal system roles cannot have grants replaced or be disabled through the API. The
  admin bootstrap role is seeded through the admin realm path.
- Owner role/membership binding is created transactionally with the tenant. Owner transfer
  revokes the old binding and activates the new one in the same transaction.
- Data policies are loaded only from the current application/realm; tenant policies must
  be global (`''`) or match the request tenant.
- Authorization cache must be invalidated after role/grant/binding/resource changes.

### Tenant and optional modules

- Tenant creation writes tenant + owner membership + required IAM initializer atomically.
- Personal/single provisioning is idempotent; multi mode leaves tenant selection to users.
- Organization members must be active tenant members. Organization/workspace/project
  mutations carry tenant scope; project creation requires an active tenant workspace.
- `TenantProfile` is metadata, not a scope, and cannot authorize data.

### Projections and files

- Resource sync deactivates removed resources; grants remain recorded but stop matching.
- Navigation sync resolves declared parents, updates system path/resource/order, preserves
  user overrides (`system = false`), and disables removed system entries.
- Dictionary sync updates/retires declared items and preserves tenant overrides. Listing
  must return one effective dictionary per namespace/code, with tenant overriding app.
- File object keys are framework generated. File limit comes from
  `console.file.maxBytes` (security floor) and is enforced while streaming. Metadata
  persistence failure deletes the object; deletion is soft metadata + object removal.

## HTTP rules

- Every route has an explicit `access` policy and uses the Service auth/scope/IAM order.
- Validate bodies for mutation routes with JSON Schema where practical; services still
  validate domain rules and never trust `scope`, IDs or arrays from the client.
- Return safe DTOs; never serialize credential hashes, session/API-key digests or secrets.
- Pagination/sort uses the shared whitelist helpers.
- Cross-tenant IDs must produce 404/403 without side effects, not an unscoped query.

## Development workflow

```text
identify the owning domain
  -> entity/indexes and migration/schema impact
  -> service transaction + validation + tenant/realm filter
  -> component provide/inject
  -> endpoint access/schema/DTO
  -> contribution resource/navigation/settings/dictionary if public
  -> domain regression + endpoint isolation test
  -> regenerate DDL if entity metadata changed
  -> update README / design reference
```

```bash
pnpm vitest run packages/console/test
pnpm typecheck
pnpm build
node scripts/generate-db-schema.mjs   # only after entity changes
pnpm schema:test
pnpm test
```

DDL is generated from ORM metadata; never hand-edit one dialect only. Existing deployed
databases require a migration; generated `001_console_schema.sql` is for fresh installs.

## Review checklist

- [ ] Every tenant/application query has an explicit filter.
- [ ] Portal role/grant/binding and target IDs cannot cross tenant.
- [ ] Mutation schemas and service validation reject malformed/missing input.
- [ ] Tenant owner transfer keeps IAM bindings consistent.
- [ ] Settings resolve per realm; security floor cannot be overridden.
- [ ] Credential/setting unique keys include application/realm where designed.
- [ ] Navigation/dictionary sync handles removal and override precedence.
- [ ] File limit enforced before full object persistence; cleanup on failure.
- [ ] Errors use stable Console codes and do not leak internals.
- [ ] Tests cover cross-tenant reads and mutations, not only list filtering.
- [ ] Docs/schema/test counts match the implemented behavior.

See `packages/console/README.md` for the domain guide and API table.
