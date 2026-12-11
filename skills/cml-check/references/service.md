# @comlino/service — Module Reference

## Purpose

`@comlino/service` is the protocol/DTO adapter between HTTP and the domain layer:

- declared API registry;
- Fastify HTTP adapter;
- authentication/authorization ports;
- request context and Scope selector parsing;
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
  -> authentication
  -> Scope selector
  -> resource authorization
  -> params/query/body/header schema validation
  -> handler
  -> field policy / Result
  -> audit / access log
```

A schema-valid request is not authorized. A bearer-only request skips the cookie CSRF
verifier. CSRF failure must use the standard forbidden Result envelope.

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

`AuthProvider` converts verified transport credentials to a `Principal`; public routes
may remain anonymous. `AuthorizationPort` returns a branded `AuthorizationContext`;
Service checks the brand, resource equality and scope containment. The default ports are
anonymous authentication + deny authorization.

## Context

- Incoming request/trace ids are reused only when they match the strict pattern.
- Scope is selected from an explicit header or read-only query fallback.
- Scope headers are untrusted; IAM revalidates membership and parent relationships.
- Malformed compact/JSON selectors are rejected.
- Timezone must be a valid IANA value; invalid input is a 400 validation error.
- No Scope selector defaults to `system`, which is a deployment-wide control position.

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
- [ ] Every route declared before freeze; access policy validated.
- [ ] CSRF/CORS/authentication/scope/authorization order preserved.
- [ ] Schema validation after authorization; no handler execution on failure.
- [ ] `AuthorizationContext` brand/resource/scope checked.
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
