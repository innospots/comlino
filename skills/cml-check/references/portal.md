# Portal Preset — Check Reference

## Purpose

`@comlino/portal` composes the Portal realm: self-service identity, tenant provisioning,
Console domains, Pactor web and HTTP. It is a composition package, not a UI or runtime.
Portal also owns realm-specific identity services/endpoints: registration OTP and
registration, contact binding and password reset, backed by `ptl_user`/`ptl_credential`/`ptl_session`.

## Boundary

```text
console <- portal
service/web <- portal
admin must never be imported by portal
```

Tenant remains the isolation boundary. Admin and Portal are separate processes,
identity realms and auth keys sharing a physical schema.

- Browser data scope is session-backed (`tenantId`/`workspaceId`/`projectId` +
  `scopeVersion`); cookies mirror it and URL query scope parameters are ignored.
  Switching selection uses `ScopeAccessHandler` ownership checks, then updates session
  and mirror cookies together; Portal no-selection resolves `none` (fail closed).
- Scoped Portal routes declare `dataScope` (`tenant`/`workspace`/`project`); login
  `dataScope` and scope version are surfaced to the client.
- Identity OTP endpoints: `POST /api/auth/register/otp` and extended `POST /api/auth/register`
  (email/phone account identifier; requires a `purpose=register` code when
  `security.otp.enabled=true`), `POST /api/auth/contact/otp`, `POST /api/auth/contact/bind`
  (authenticated), `POST /api/auth/password/forgot` and `POST /api/auth/password/reset`
  (public). Services delegate shared templates from Console with Portal repositories;
  reset revokes all Portal sessions; codes travel only via `identity.otp.send` events.

## Profiles and capabilities

| Profile | Tenant mode | Optional modules |
|---|---|---|
| omitted | multi | full compatibility defaults |
| `saas` | multi | profile, workspace, project |
| `single` | fixed tenant | profile, workspace |
| `personal` | personal tenant | profile |
| `custom` | explicit | only caller-declared modules |

Rules:

- `custom` defaults optional modules off; explicit overrides enable them.
- `project` requires `workspace`; invalid combinations fail startup.
- Components, entities, resources, routes and HTTP `after` dependencies use the same
  resolved capability set.
- Tenant mode controls `/api/tenants` creation: only `multi` allows it.
- Personal and single modes provision lazily on registration; they are not created by
  the preset at application startup.
- Only the first single-mode user is owner; later members have membership but need roles.
- Tenant profile provisioning uses `ensure` and must never overwrite existing user data.
- Do not expose tenant switching/creation UI or APIs as available when the profile
  disables them.

## Startup bootstrap

- Optional `bootstrapPortal(ctx, { root, tenantMode })` reads
  `config/bootstrap/{roles,users}.yaml`.
- Users go through normal registration, so personal/single tenant and profile provisioning
  still run.
- Portal roles are tenant-scoped: create/declare roles inside each bootstrapped user's
  tenant, then bind the user at tenant scope. `resources` is a flat resource-code list.
- Existing users keep passwords; role/binding creation is idempotent. Multi mode without a
  tenant cannot bind tenant roles and must report it.

## Testing

- Profile matrix component/entity filters.
- Personal/single registration, idempotent tenant provisioning and profile preservation.
- Capability trimming and generated HTTP dependencies.
- Page/API authorization and cross-tenant isolation are tested in Console/Web tests.

```bash
pnpm vitest run packages/portal/test packages/console/test
pnpm typecheck
pnpm build
pnpm test
```

## Review checklist

- [ ] Profile/capability defaults are explicit and validated.
- [ ] Components/entities/resources/pages/HTTP dependencies agree.
- [ ] Personal/single provisioning is idempotent and profile-safe.
- [ ] Tenant creation is disabled outside multi mode.
- [ ] Portal never imports Admin.
- [ ] Auth keys, sessions and tokens are isolated from Admin.
- [ ] Portal registration/contact-binding/password-reset services use only `ptl_*`
      repositories, honor `security.otp.enabled`, consume codes once transactionally and
      reject Admin or wrong-purpose codes.
- [ ] Session-backed data scope, switch-scope ownership checks and `none` fail-closed
      behavior are covered.
- [ ] README and profile tests match actual behavior.
