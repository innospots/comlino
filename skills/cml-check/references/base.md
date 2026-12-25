# @comlino/base — Module Reference

## Purpose

`@comlino/base` contains framework contracts that are safe to use in browsers, Node,
SDK clients and server code:

- stable status codes and error classes;
- success/failure envelopes and page results;
- pagination and stable sort rules;
- identity, Scope, ownership and authorization context types;
- structured row predicates and field policies;
- locale/timezone helpers and interpolation;
- in-process event/audit contracts;
- small pure helpers such as `buildTree()`.

It is a **contract package**, not a runtime service package.

## Hard boundary

Do not import or depend on:

- `cordis` or any service/container;
- MikroORM or database drivers;
- Node-only modules such as `node:fs`, `node:crypto`, `node:async_hooks`;
- Fastify/Express or any HTTP server;
- React, Pactor browser APIs or DOM globals.

Tests must remain runnable in a plain Node/Vitest process. If a function needs time,
database, filesystem, network or a service, it belongs in `core` or above.

## Module map

| File | Responsibility | Key exports |
|---|---|---|
| `status.ts` | Stable codes, HTTP mapping, message keys, duplicate detection | `StatusCode`, `defineCodes()`, `StatusRegistry`, `CommonCodes`, `AuthCodes`, `ScopeCodes`, `ResourceCodes`, `BusinessCodes`, `ServiceCodes`, `SystemCodes` |
| `exception.ts` | Framework errors and safe normalization | `ComlinoError`, `BusinessError`, `ValidationError`, `AuthenticationError`, `AuthorizationError`, `ScopeError`, `NotFoundError`, `ConflictError`, `InfrastructureError`, `RateLimitError`, `UpstreamTimeoutError`, `normalizeError()`, `isExpectedError()` |
| `response.ts` | JSON transport envelope and page shape | `Result<T>`, `PageResult<T>`, `success()`, `failure()`, `pageResult()` |
| `query.ts` | Pagination, sort whitelist, ID parsing | `PageQuery`, `PageQueryOptions`, `normalizePageQuery()`, `pageToOffset()`, `parseId()` |
| `i18n.ts` | Locale/timezone primitives | `resolveLocale()`, `parseAcceptLanguage()`, `validateTimezone()`, `interpolate()` |
| `identity.ts` | Identity domain and principal types | `Realm`, `Principal`, `Subject`, `anonymousPrincipal()`, `systemPrincipal()`, `servicePrincipal()` |
| `scope.ts` | Access position, DataScope and branded verified data scope | `Scope`, `DataScope`, `DataScopeLevel`, `DataScopeRequirement`, `VerifiedDataScope`, `isVerifiedDataScope()`, `parseScope()`, `scopeContains()`, `scopeKey()`, `tenantIdOf()`, `sameTenant()` |
| `ownership.ts` | Owned-resource vocabulary | `Ownership`, `OwnerType`, `isOwner()`, `ownershipKey()` |
| `context.ts` | Request/execution/authorization context | `RequestContext` (includes optional `dataScope`), `ExecutionContext`, `AuthorizationContext`, `FieldAccess`, `Predicate`, `isAuthorizationContext()` |
| `predicate.ts` | Safe row predicate AST and field-policy intersection | `validatePredicate()`, `mergePredicates()`, `evaluatePredicate()`, `predicateFields()`, `intersectFieldPolicies()` |
| `events.ts` | Domain/audit/outbox contracts | `DomainEvent`, `AuditEvent`, `OutboxEntry`, `EventHandler` |
| `identity-events.ts` | Identity OTP delivery event contract | `IDENTITY_OTP_SEND_EVENT`, `IdentityOtpSendPayload`, `IdentityOtpRealm`, `IdentityOtpChannel`, `IdentityOtpPurpose` |
| `types.ts` | Small shared types/tree helper | `Mapper`, `Codec`, `TreeNode`, `buildTree()` |

## Development rules

### Status codes

Use `defineCodes()` for every new public business namespace:

```ts
export const CustomerCodes = defineCodes('CRM', {
  NAME_EXISTS: { httpStatus: 409, messageKey: 'crm.customer.nameExists' }
})
```

- Code shape is `NAMESPACE.NAME`; both use uppercase identifiers.
- `messageKey` is stable and resolved by the presentation layer.
- Do not change a published code when only translations or HTTP mapping change.
- Register contributed codes with `StatusRegistry` during startup; duplicates fail.
- Unknown errors must become a generic internal error via `normalizeError()`; do not expose SQL,
  filesystem paths, credentials or stack text in client payloads.

### Scopes

- `system` and `platform` are deployment-wide control positions.
- `tenant` is the mandatory data boundary for tenant data.
- `workspace` and `project` are optional nesting inside a tenant.
- `Scope` includes `{ type: 'none' }` for unselected Portal requests; `none` contains
  nothing and never authorizes data. `ScopeType` excludes `none`.
- `scopeContains(parent, child)` is a containment check, not a role check.
- `parseScope()` validates shape; it must not be treated as authorization proof.
- `DataScope` describes the selected domain (`none`/`tenant`/`workspace`/`project` +
  `version`). `VerifiedDataScope` has a private brand and is only issued by
  `ScopeAccessHandler`; business code must use `isVerifiedDataScope()` and never construct
  or promote a plain object into a verified scope. Authorization services must still
  verify membership, bindings and parent relationships.

### Pagination

`normalizePageQuery()` is the only public path that should turn untrusted query input
into a `PageQuery`:

```ts
const query = normalizePageQuery(
  { page: 1, pageSize: 20, sort: 'createdAt:desc' },
  { allowedSorts: ['id', 'createdAt', 'name'], maxPageSize: 200 }
)
```

- Reject unknown sort fields and directions.
- Preserve a stable `id` tie-breaker where allowed.
- Repositories may enforce their own `allowedSorts`; both layers are deliberate.
- Do not interpolate sort fields into SQL.

### Predicates and field policies

Use the structured AST; never concatenate SQL:

```ts
const predicate = validatePredicate({
  op: 'and',
  children: [
    { field: 'tenantId', op: 'eq', values: ['t1'] },
    { field: 'status', op: 'in', values: ['ACTIVE', 'PENDING'] }
  ]
})
```

- Scalar operators require exactly one value; `in` accepts multiple values.
- Enforce depth/node/value limits when accepting policy JSON from storage.
- `intersectFieldPolicies()` is conservative: `omit` wins over `mask`, which wins over `read`.
- Treat `omit`/secret fields as fail closed.

### Identity and authorization context

- A `Principal` never carries roles or scopes; roles are resolved per request.
- `anonymous` is only for public entry points.
- System/service work must declare an explicit actor and scope.
- `AuthorizationContext` carries a framework brand; ordinary objects must not be accepted as proof.

### Events

- `DomainEvent` is an in-process contract, not a delivery guarantee.
- Cross-process reliability requires an outbox backed by the same database.
- Audit events are business audit, not technical logs.

## Development workflow

When adding or changing a base contract:

1. Locate the owning file and read its tests.
2. Keep the function pure and runtime-free.
3. Update the public export from `packages/base/src/index.ts`.
4. Add/extend tests under `packages/base/test/`.
5. Run:

```bash
pnpm vitest run packages/base/test
pnpm typecheck
```

## Review checklist

- [ ] No Node/Cordis/ORM/HTTP/React imports.
- [ ] New status codes use `defineCodes()`; no ad-hoc code strings.
- [ ] Error messages are safe and details are field-scoped.
- [ ] Pagination rejects unknown sorts and handles a stable tie-breaker.
- [ ] Scope containment behavior is documented when `system`/`platform`/`none` is
      involved; `VerifiedDataScope` is never forged or treated as a plain shape.
- [ ] Predicate input is bounded and cannot become raw SQL.
- [ ] Public exports are added intentionally; no accidental internal types leak.

## Common mistakes

- Treating `parseScope()` as authorization.
- Assuming `scopeContains(system, tenant)` enforces a tenant boundary; `system` is intentionally global.
- Using `any` to pass a policy or context object without validation.
- Adding database or HTTP concerns to this package.
- Changing status code strings for cosmetic reasons.
