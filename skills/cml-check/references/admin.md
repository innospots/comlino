# Admin Preset — Check Reference

## Purpose

`@comlino/admin` composes the Admin realm plus controlled operations over Portal data.
It is not a Portal administrator account and never calls Portal HTTP.

## Boundary

```text
console <- admin
service/web <- admin
portal must never be imported by admin
```

Admin uses Admin identity/role tables, a separate auth key/process, and shared physical
Portal tenant/user/audit tables for controlled operations.

## Required behavior

- Operational routes use `scope: 'system'` and `admin.*` resources; legacy `operations.*`
  aliases remain compatibility-only.
- Admin mutations have audit declarations; critical mutations fail closed on audit failure.
- Admin operations read Portal data through shared entities/services, never Portal HTTP.
- Admin operational routes use system scope and explicit global/boundary repositories
  for cross-tenant reads; they do not rely on Portal per-tenant data scope.
- Production DB accounts need only the required Portal read/control grants.
- `seedAdminSuperRole` is controlled bootstrap only, idempotent, and never a default
  admin/admin password.
- Capabilities must drive Console components/entities/contributions and HTTP dependencies.
- Admin must not expose Portal self-service tenant creation.
- Admin does not offer self-registration (`POST /api/auth/register` remains refused).
  Admin-owned identity services (`AdminContactBindingService`, `AdminPasswordResetService`)
  use only `adm_user`/`adm_credential`/`adm_session` repositories and register
  `POST /api/auth/contact/otp`, `POST /api/auth/contact/bind`, `POST /api/auth/password/forgot`,
  `POST /api/auth/password/reset`; `security.otp.enabled` gates binding verification and
  password reset always requires a code. Admin user creation accepts optional `phone`
  and optional `userType`/`realm`; `adm_user` has indexed `userType` (`user_type`,
  default `opt`, free-form consuming-side classification) and reserved nullable `realm`
  (indexed), exposed on admin `SafeUser`, create-user API, `AdminUserService` and
  bootstrap users.yaml; `ptl_user` must not gain these columns.
  Verification codes travel only through `identity.otp.send` events.
- Admin/Portal tokens, sessions, auth keys and caches are never shared.
- Admin capabilities trim optional Console modules consistently; default compatibility
  remains explicit.
- Every operations route requires negative tests for unauthenticated and missing-resource
  access, plus audit persistence tests.

## Startup bootstrap

- Optional `bootstrapAdmin(ctx, { root })` reads `config/bootstrap/{roles,users}.yaml`.
- Roles are system roles; `resources` is a flat resource-code list; `administrator: true`
  grants every admin-target resource.
- Users are created only when missing; existing passwords are never overwritten; bindings
  at system scope are idempotent.
- Keep `BOOTSTRAP_ADMIN_*` as a controlled first-admin path; never ship default weak creds.
- Unknown resource codes are skipped with a warning, not silently granted.

## Workflow

Read [standards.md](standards.md), [testing.md](testing.md),
[console.md](console.md) and the Admin README before changing routes or capabilities.

```bash
pnpm vitest run tests/admin.test.ts packages/console/test
pnpm typecheck
pnpm build
pnpm test
pnpm lint:arch
```

## Review checklist

- [ ] Admin preset includes correct Console capabilities and conditional HTTP dependencies.
- [ ] Admin routes use system scope and `admin.*` resources; `operations.*` is legacy only.
- [ ] Cross-realm tokens/keys are impossible.
- [ ] Admin never calls Portal HTTP.
- [ ] Admin OTP/reset/binding flows touch only `adm_*` identity tables and reject Portal codes.
- [ ] Audit declarations and audit failure behavior are tested.
- [ ] Production DB permission assumptions are documented.
- [ ] `seedAdminSuperRole` is idempotent and cannot create a default weak account.
