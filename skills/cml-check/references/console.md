# @comlino/console — Module Reference

## Purpose

`@comlino/console` owns shared platform domains for Admin and Portal:

- identity: users, password credentials, sessions, login audit, OTP verification (`cm_otp`),
  password reset and contact binding templates, and base registration;
- IAM: resources, roles, grants, scoped bindings and field policies;
- tenant lifecycle: tenants, memberships, invitations, owner transfer, tenant profile;
- workspace / project optional scope modules;
- navigation, dictionaries, settings and operation audit.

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
| identity | `identity/domain/entity/`, `identity/repository/otp.repository.ts`, `identity/service/{identity,identity-registration,otp,password-reset,contact-binding}.service.ts`, `identity/domain/mapper/safe-user.mapper.ts` (`ScopeAccessHandler` owner) |
| IAM | `iam/domain/entity/`, `iam/service/iam.service.ts` |
| tenant | `tenant/domain/entity/`, `tenant/service/{tenant,tenant.initializer,tenant-profile}.service.ts` |
| workspace/project | `<domain>/{domain/entity,repository,service}/` |
| navigation/dictionary/settings | `<domain>/{domain/entity,service,repository}/` |
| audit | `audit/domain/entity/`, `audit/service/audit.service.ts` |

## Invariants

### Isolation and identity

- Tenant is the business isolation boundary. Do not add a new `grantGroup` layer.
- Admin and Portal use different identity/role tables and realms, while sharing the
  `applicationId` and the same database schema.
- Browser sessions persist the authoritative `tenantId`/`workspaceId`/`projectId` and
  `scopeVersion`; cookies mirror the selection for UI and legacy callers. URL query scope
  parameters are ignored. Session scope changes increment `scopeVersion` and audit
  `SCOPE_SELECTED`; denied ownership checks audit `SCOPE_DENIED`.
- Identity reads the configured session cookie (`security.cookie.names.session`, default
  `comlino_session`) and CSRF cookie names; realm endpoints receive the same resolved
  `CookiePolicy.names`. Console request-level tenant/workspace/project data uses
  `DataRepository` with a branded `VerifiedDataScope`; identity/IAM/settings/audit and
  other global tables use explicit boundary filters and never receive tenant conditions.
- Login chooses the sole ACTIVE tenant membership when exactly one exists; otherwise
  session data scope is `none`. Switching validates membership/parent chain first and
  writes session + returned cookies together; failure leaves both unchanged.
- URL target tenant must equal the authorized request tenant before a tenant mutation.
- Password credentials are unique by `(applicationId, type, identifier)`, not globally.
- OTP: `OtpService` (`ctx.identityOtp`, separate from `IdentityService`) creates digest-only
  `cm_otp` rows, enforces cooldown/expiry/max attempts, consumes once and publishes
  `IDENTITY_OTP_SEND_EVENT` (`identity.otp.send`) via `domainEvents`; external listeners
  deliver mail/SMS and must not log `code`. `queryOtp` returns metadata only. Queries always
  filter `applicationId + realm + purpose + channel + target`; email uses high-entropy tokens,
  sms uses 6-digit codes. `security.otp.enabled` (default false) gates registration OTP and
  contact binding in realm services; password reset always requires a code.
- `IdentityRegistrationService` owns unified account identifier rules (`username`/`email`/
  `phone`), email/phone uniqueness conflicts, and maps `SafeUser` (`phone`,
  `contactBindingRequired`; admin rows also `userType`/`realm`); `IdentityService.register`
  delegates and still invokes `onUserReady`. Admin `register` options carry optional
  free-form `userType` (blank/default `opt`, max 32 chars) and nullable `realm` (max 32);
  Portal persistence ignores admin-only fields. Generic `PasswordResetService` and
  `ContactBindingService` take `PasswordResetTarget` / `ContactBindingTarget` ports
  implemented by realm repositories.
- `passwordChangeRequired` marks bootstrap default or admin-reset passwords; credential
  `expiresAt` is null (never expires) or an absolute expiry. Login returns
  `passwordChangeRequired` and `passwordExpired`; either forces a
  `PASSWORD_CHANGE_REQUIRED` restricted session until the password is changed. Changing
  the password rejects reuse of the current password, clears the flag and expiry,
  revokes every session and clears cookies. Admin reset returns a one-time 7-day temporary
  password (`POST /api/iam/users/:id/reset-password`), generated when `password` is
  omitted/empty or administrator-supplied when provided, and sets the flag. Admin user
  creation (`POST /api/iam/users`) creates the user with optional system-role bindings in
  one transaction and sets `passwordChangeRequired = true`.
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
- Authorization cache must be invalidated after role/grant/binding/resource changes.
- IAM no longer generates data-domain row predicates; it rejects scope `none` and keeps
  grant field/row rules. Entity data-domain filtering belongs to repositories.

### Tenant and optional modules

- Tenant creation writes tenant + owner membership + required IAM initializer atomically.
- Personal/single provisioning is idempotent; multi mode leaves tenant selection to users.
- Workspace/project mutations carry tenant scope; project creation requires an active
  tenant workspace. `ORGANIZATION` is only a tenant type value, not an organization domain.
- `TenantProfile` is metadata, not a scope, and cannot authorize data.

### Projections

- Resource sync deactivates removed resources; grants remain recorded but stop matching.
- Navigation sync resolves declared parents, updates system path/resource/order, preserves
  user overrides (`system = false`), and disables removed system entries.
- Dictionary sync updates/retires declared items and preserves tenant overrides. Listing
  must return one effective dictionary per namespace/code, with tenant overriding app.
## HTTP rules

- Every route has an explicit `access` policy; scoped data routes declare `dataScope`
  and pass `ScopeAccessHandler` ownership verification before IAM/authorization.
- Validate bodies for mutation routes with JSON Schema where practical; services still
  validate domain rules and never trust `scope`, IDs or arrays from the client.
- Return safe DTOs; never serialize credential hashes, session digests or secrets.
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
databases apply dated versions under `schemas/database/versions/`; generated
`latest/<dialect>/ddl/001_console_schema.sql` is for fresh installs only.

## Review checklist

- [ ] Every tenant/application query has the correct data boundary (entity-derived
      `DataRepository` scope for scoped data, explicit filter for global tables).
- [ ] Portal role/grant/binding and target IDs cannot cross tenant.
- [ ] Session-backed data scope, switch-scope persistence, stale-cookie resync and
      `none` fail-closed behavior are covered.
- [ ] Mutation schemas and service validation reject malformed/missing input.
- [ ] Tenant owner transfer keeps IAM bindings consistent.
- [ ] Settings resolve per realm; security floor cannot be overridden.
- [ ] Credential/setting unique keys include application/realm where designed.
- [ ] OTP rows store only HMAC digests; plaintext codes exist only in `identity.otp.send`
      events, never in logs/audit/errors; realm/purpose/channel/target isolation, expiry,
      attempt lockout and one-time transactional consume are covered.
- [ ] Password reset and contact-binding flows honor `security.otp.enabled` where specified
      (password reset always requires a code) and `forgot` does not enumerate accounts.
- [ ] Navigation/dictionary sync handles removal and override precedence.
- [ ] Errors use stable Console codes and do not leak internals.
- [ ] Tests cover cross-tenant reads and mutations, not only list filtering.
- [ ] Docs/schema/test counts match the implemented behavior.

See `packages/console/README.md` for the domain guide and API table.
