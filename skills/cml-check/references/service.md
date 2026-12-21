# @comlino/service — Module Reference

## Purpose

`@comlino/service` is the protocol/DTO adapter between HTTP and the domain layer:

- declared API registry;
- Fastify HTTP adapter;
- authentication/authorization ports;
- request context, session-backed data-scope resolution and scope selector parsing;
- JSON Schema validation;
- safe exception/Result mapping;
- OpenAPI generation;
- SSE and CSV transfer helpers.

It does not own domain rules, authorization grants or repository row predicates.

## Boundary

```text
core/base <- service <- console/admin/portal
core/base <- extensions
```

Service must not import Console or business domains. Console implements
`AuthProvider`/`AuthorizationPort`; Service calls those ports.

## Request order

The implemented order is:

```text
requestId/traceId
  -> CORS/CSRF
  -> authentication (Principal + optional session dataScope/restrictions)
  -> session restriction gate (default deny, route must opt in)
  -> scope resolution / data-scope ownership verification
  -> resource authorization
  -> params/query/body/header schema validation
  -> handler
  -> field policy / Result
  -> audit / access log
```

A schema-valid request is not authorized. A bearer-only request skips the cookie CSRF
verifier. CSRF failure must use the standard forbidden Result envelope. Routes declaring
`dataScope` require an authenticated principal and a configured `ScopeAccessHandler`;
verification fails before resource authorization or schema validation and never runs the
handler. `AuthProvider.authenticateIdentity()` may return session restrictions; any
restricted identity is rejected with `AUTH.PASSWORD_CHANGE_REQUIRED` (403) unless the
route declares `allowSessionRestrictions` for every active restriction, before scope,
authorization, validation or handler execution. The active restrictions are exposed on
`RequestContext.sessionRestrictions`.

## API registry

- Every business route is registered through `ctx.api.register()`.
- Business paths start with `/api/`; system routes (health/docs/static) are explicit.
- Duplicate id or method+path fails registration.
- Access policy is mandatory and validated.
- Path parameters must be valid and unique.
- The registry freezes before Fastify is mounted.
- `onRoute` rejects undeclared routes; static wildcard and automatic OPTIONS/HEAD are
  framework-owned exceptions.
- Route paths are normalized once at registration.

## HTTP adapter rules

- Every response carries `x-request-id`, `nosniff`, frame denial and referrer policy.
- CSP is explicit through `csp`; Service does not choose a policy silently.
- CORS origins are an exact allowlist; `*` is allowed only without credentials.
- Static assets/SPA fallback must not expose server YAML/DSL or arbitrary files.
- Streaming downloads must use the safe Content-Disposition helper.
- Native response status codes must be valid HTTP statuses.
- Result mode applies the authorization field policy; secret-shaped fields are omitted.
- Unknown exceptions map to `SYSTEM.INTERNAL_ERROR`; SQL/config/secrets must not leak.
- Health liveness is cheap; readiness reflects dependencies and draining state.

## Ports

`AuthProvider` converts verified transport credentials to a `Principal`; it may also
implement `authenticateIdentity()` to return the server-side session data scope and
`commitScope()` to persist a verified selection for a legacy session. `AuthorizationPort`
returns a branded `AuthorizationContext`; Service checks the brand, resource equality and
scope containment. `ScopeAccessHandler` owns membership/parent-chain verification for
routes declaring `dataScope` and issues the branded `VerifiedDataScope`. The default
ports are anonymous authentication + deny authorization.

## Context

- Incoming request/trace ids are reused only when they match the strict pattern.
- Scope selectors resolve from explicit `x-comlino-scope` / per-id headers, then scope
  cookies; URL query parameters are always ignored. Cookie names default to `comlino_*`
  and are overridden by `security.cookie.names` (partial; omitted keys fall back);
  `GET /api/runtime-config` exposes the resolved `cookieNames` for the browser helpers.
- For cookie-authenticated browser sessions, the server-side session `dataScope` is
  authoritative and cookies are only a UI mirror; a mismatch logs `SCOPE_STALE` and
  rewrites the cookies. Legacy sessions (`scope_version < 0`) fall back to the selector
  once and commit the verified scope. Non-Portal realms do not use a tenant data scope:
  an empty session data scope resolves to their realm default `system`, never `none`.
- Scope headers are untrusted; IAM/`ScopeAccessHandler` revalidates membership and parent
  relationships. `security.scopeHeaders: 'service-only'` ignores `x-comlino-*` scope
  headers for user principals; the default `any` keeps compatibility.
- Malformed compact/JSON selector headers are rejected with `SCOPE.INVALID_SCOPE`;
  malformed cookies are skipped.
- A Portal request with no selected scope resolves to `none` (fail closed). Non-Portal
  realms keep `system` as the empty-selector default.
- `RouteDefinition.dataScope` declares `tenant` / `workspace` / `project`, optional
  workspace/project membership checks, or `none` with a reason. Public routes cannot
  require a data scope; non-GET/HEAD scoped routes must use `resource` access.
- Each response carries `x-comlino-scope-version`.
- Timezone must be a valid IANA value; invalid input is a 400 validation error.

## Validation

- Ajv 2020; no type coercion, no additional-property removal.
- Errors become stable field details under `body/query/params/headers`.
- Boolean `false` schema rejects all values.
- Invalid schema compilation is wrapped as a service error.
- Schema validation does not authorize; it runs after authorization.

## Audit / access logs

- Technical access logs contain method, route template, status, code, duration and
  request correlation only; no query/body by default.
- Audit is an optional port; `NoopAuditPort` is used when absent.
- `audit.captureFields` captures only explicitly whitelisted request fields.
- Critical audit failures fail closed; non-critical failures are logged.
- A success audit must not be recorded for a response serialization failure.

## SSE / CSV

- SSE events sanitize id/event/retry and preserve multi-line data.
- Heartbeat is 15 seconds and is cleared on finish/disconnect.
- Disconnect should cancel producer work through the request signal.
- CSV export is streaming; formula injection is neutralized.
- CSV parsing rejects unclosed quotes and duplicate headers.
- Filename headers use RFC 5987 encoding.

## Review checklist

- [ ] No Console/business-domain imports.
- [ ] Every route declared before freeze; access policy and `dataScope` declarations validated.
- [ ] CSRF/CORS/authentication/scope verification/authorization order preserved.
- [ ] Session data scope is authoritative; URL query scope parameters are ignored.
- [ ] `ScopeAccessHandler` configured for `dataScope` routes; anonymous callers get 401,
  non-members/foreign ids get 404, and rejected requests change no session/cookie state.
- [ ] Schema validation after authorization; no handler execution on failure.
- [ ] `AuthorizationContext` brand/resource/scope and `VerifiedDataScope` brand checked.
- [ ] Response field policy and secret-shape omission are applied.
- [ ] Errors never expose internals; request ids are present.
- [ ] CSP/CORS/static/SPA options are explicit and safe.
- [ ] Stream/SSE cleanup, cancellation and headers are safe.
- [ ] Tests cover malformed input, auth failures, audit failures and response modes.

## Commands

```bash
pnpm vitest run packages/service/test
pnpm typecheck
pnpm build
```

See `packages/service/README.md` for the complete protocol and option reference.
