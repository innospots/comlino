# Comlino Business Status Codes

Status codes are stable machine-readable error contracts. They are independent from
HTTP status, translations and entity state. Read with [code-standards.md](code-standards.md)
and [integration-standards.md](integration-standards.md).

## 1. Definition contract

Use `defineCodes()` from `@comlino/base`:

```ts
import { defineCodes } from '@comlino/base'

export const NoteCodes = defineCodes('WORKSPACE_NOTE', {
  TITLE_REQUIRED: {
    httpStatus: 422,
    messageKey: 'workspace.note.titleRequired'
  }
})
```

Each code has:

| Field | Meaning |
|---|---|
| `code` | Stable `<NAMESPACE>.<NAME>` identifier |
| `httpStatus` | Transport mapping, not the business identity |
| `messageKey` | i18n key resolved by the presentation layer |
| `retryable` | Only for transient retry-safe failures |

Rules:

- Namespace `^[A-Z][A-Z0-9_]*$`; name `^[A-Z][A-Z0-9_]*$`.
- Use `<DOMAIN>_<FEATURE>` for the namespace: `PROFILE_CONTACT`,
  `PROFILE_PREFERENCE`, `WORKSPACE_NOTE`, `PROJECT_TASK`.
- One feature owns one namespace. Do not create a central enum of all business codes.
- Do not reuse a code with a different meaning. Removing/renaming a code is a public
  contract change.
- Do not duplicate framework codes (`RESOURCE.NOT_FOUND`, `AUTH.FORBIDDEN`,
  `SCOPE.ACCESS_DENIED`, ...) inside a feature namespace.
- A code is declared once and registered once through contributions.
- Never encode SQL, stack traces, secrets or internal identifiers in a code/message.
- `retryable: true` is only for transient failures (timeout, rate limit, version conflict,
  expired token); never for validation or authorization failures.

## 2. File and naming rules

```text
<feature>/domain/status/<feature>.status.ts
```

```ts
export const ContactCodes = defineCodes('PROFILE_CONTACT', { ... })
```

- Class/const name: `<Feature>Codes` (`ContactCodes`, `PreferenceCodes`, `NoteCodes`,
  `TaskCodes`).
- File: `<feature>.status.ts`; one feature namespace per file.
- Admin-only codes use a separate namespace/file, e.g.
  `PROFILE_ADMIN_PREFERENCE` / `preference.admin.status.ts`.
- Export the file from the feature `index.ts`; do not deep-import across packages.
- Register with `registrar.statusCodes([...Object.values(FeatureCodes)])` in the owning
  package contribution.
- Add every `messageKey` to all supported locale catalogs. Startup fails when a default
  locale message is missing.

## 3. HTTP mapping

| HTTP | Use | Typical code |
|---:|---|---|
| 200 | success | `OK` |
| 201 | created | route `successStatus: 201` |
| 204 | no content | route `successStatus: 204` |
| 400 | malformed request/query/params | `COMMON.INVALID_ARGUMENT`, `COMMON.VALIDATION_FAILED`, `SCOPE.INVALID_SCOPE` |
| 401 | missing/invalid authentication | `AUTH.UNAUTHENTICATED`, `AUTH.TOKEN_EXPIRED` |
| 403 | authenticated but denied | `AUTH.FORBIDDEN`, `SCOPE.ACCESS_DENIED` |
| 404 | target not found | `RESOURCE.NOT_FOUND` |
| 409 | conflict/duplicate/version | `RESOURCE.CONFLICT`, `RESOURCE.VERSION_CONFLICT` |
| 422 | well-formed but violates a business rule | feature code, e.g. `PROJECT_TASK.INVALID_STATUS` |
| 429 | rate limited | `SERVICE.RATE_LIMITED` |
| 500 | unexpected internal failure | `SYSTEM.INTERNAL_ERROR` |
| 503 | dependency unavailable | `SERVICE.UNAVAILABLE` |
| 504 | upstream timeout | `SERVICE.UPSTREAM_TIMEOUT` |

Do not use 400 for domain-rule violations that passed schema validation; use 422.
Do not use 403 for a missing row; use 404. Do not use 409 for input shape errors.

## 4. Framework codes

| Namespace | Codes |
|---|---|
| `COMMON` | `INVALID_ARGUMENT`, `VALIDATION_FAILED` |
| `AUTH` | `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED` |
| `SCOPE` | `ACCESS_DENIED`, `INVALID_SCOPE` |
| `RESOURCE` | `NOT_FOUND`, `CONFLICT`, `VERSION_CONFLICT` |
| `BUSINESS` | `RULE_VIOLATION` |
| `SERVICE` | `RATE_LIMITED`, `UNAVAILABLE`, `UPSTREAM_TIMEOUT` |
| `SYSTEM` | `INTERNAL_ERROR` |

`BUSINESS.RULE_VIOLATION` is the generic fallback. Prefer a feature code when the client
can act on the specific rule.

## 5. Module status codes

### `CONSOLE`（共享身份/租户领域）

| Code | HTTP | Meaning | Message key |
|---|---:|---|---|
| `CONSOLE.ROLE_IN_USE` | 409 | Role still referenced/assigned | `console.roleInUse` |
| `CONSOLE.LAST_OWNER` | 409 | Cannot remove the last owner | `console.lastOwner` |
| `CONSOLE.INVALID_INVITATION` | 400 | Invitation invalid or expired | `console.invalidInvitation` |
| `CONSOLE.TENANT_DISABLED` | 403 | Tenant disabled | `console.tenantDisabled` |
| `CONSOLE.PASSWORD_UNCHANGED` | 422 | New password equals current password | `console.passwordUnchanged` |
| `CONSOLE.OTP_REQUIRED` | 400 | Verification code required when `security.otp.enabled` | `console.otpRequired` |
| `CONSOLE.OTP_INVALID` | 400 | Verification code invalid, expired, consumed, locked, wrong realm/purpose/channel/target | `console.otpInvalid` |

`AUTH.PASSWORD_CHANGE_REQUIRED` (403) is the framework-level gate for restricted
sessions (`passwordChangeRequired` or expired `credential.expiresAt`): only the
recovery routes and password-change page are reachable until the password is
changed.

For `POST /api/auth/password/reset`, every invalid code case (missing/expired/consumed/
wrong realm or channel/target/attempts exceeded) must return `CONSOLE.OTP_INVALID`
without disclosing which check failed. `POST /api/auth/password/forgot` never reveals
whether an account exists: unknown/disabled identifiers and cooldown return the same
success envelope (`{ accepted: true }`).

### `PROFILE_CONTACT`

| Code | HTTP | Meaning | Message key |
|---|---:|---|---|
| `PROFILE_CONTACT.INVALID_EMAIL` | 422 | Email format is invalid | `profile.contact.invalidEmail` |
| `PROFILE_CONTACT.INVALID_WEBSITE` | 422 | Website is not an http/https URL | `profile.contact.invalidWebsite` |

### `PROFILE_PREFERENCE`

| Code | HTTP | Meaning | Message key |
|---|---:|---|---|
| `PROFILE_PREFERENCE.INVALID_LOCALE` | 422 | Locale format is invalid | `profile.preference.invalidLocale` |
| `PROFILE_PREFERENCE.INVALID_TIMEZONE` | 422 | Timezone is unknown/invalid | `profile.preference.invalidTimezone` |

### `PROFILE_ADMIN_PREFERENCE`

Admin preference reads currently have no domain-specific rule. Use framework codes:
`RESOURCE.NOT_FOUND`, `AUTH.UNAUTHENTICATED/FORBIDDEN`, `SCOPE.ACCESS_DENIED`.
Do not invent a custom namespace until a real admin rule exists.

### `WORKSPACE_NOTE`

| Code | HTTP | Meaning | Message key |
|---|---:|---|---|
| `WORKSPACE_NOTE.TITLE_REQUIRED` | 422 | Title is blank/whitespace | `workspace.note.titleRequired` |
| `WORKSPACE_NOTE.CONTENT_REQUIRED` | 422 | Content is blank/whitespace | `workspace.note.contentRequired` |

### `PROJECT_TASK`

| Code | HTTP | Meaning | Message key |
|---|---:|---|---|
| `PROJECT_TASK.TITLE_REQUIRED` | 422 | Title is blank/whitespace | `project.task.titleRequired` |
| `PROJECT_TASK.DETAIL_REQUIRED` | 422 | Detail is blank/whitespace | `project.task.detailRequired` |
| `PROJECT_TASK.INVALID_STATUS` | 422 | Status is not `OPEN`/`DONE` | `project.task.invalidStatus` |

## 6. Entity state is not a status code

Entity lifecycle values are typed fields, not `StatusCode`s:

```ts
status: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE'   // note
status: 'OPEN' | 'DONE' = 'OPEN'           // task
```

Rules:

- Store lifecycle values in the entity/domain constants; document allowed transitions.
- Never reuse an error code namespace for an entity state.
- A transition violation may throw a feature status code (422) but the field value itself
  remains a typed enum/union.
- Add indexes only when the field is queried; keep the string short (`FIELD_LENGTH.flag`).

## 7. Adding a code

1. Confirm the rule is domain-specific and not covered by a framework code.
2. Add it to `<feature>/domain/status/<feature>.status.ts`.
3. Add `messageKey` entries to every supported locale.
4. Throw it from the service with `BusinessError`/`ConflictError`/`NotFoundError` as
   appropriate; do not throw from endpoint/client.
5. Register it in the owning contribution.
6. Add a positive test and a negative test asserting the exact code, HTTP mapping and no
   side effect.
7. Update the module table in this document.

## 8. Checklist

- [ ] Namespace/name match the patterns.
- [ ] Code meaning is unique and stable.
- [ ] `httpStatus` matches the HTTP mapping table.
- [ ] `messageKey` exists in all supported locales.
- [ ] `retryable` is set only for transient failures.
- [ ] Framework codes are reused for auth/scope/not-found/conflict/validation.
- [ ] Status codes are registered through contributions.
- [ ] Service throws the code; endpoint does not invent error strings.
- [ ] Negative tests assert the code and confirm no side effects.
- [ ] Entity lifecycle values are separate typed fields, not error codes.
