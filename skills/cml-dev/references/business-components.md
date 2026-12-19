# Business component development and integration

Use this guide when a domain needs to expose functionality to another feature,
extension, realm adapter or app. The reference implementation is
`examples/admin-portal/packages/profile-{core,portal,admin}`. Treat the example as
evidence of supported wiring, not as a requirement to copy its directory names or
all of its exports. Keep the API as small as the actual consumer requires.

## Choose how a consumer uses the feature

| Consumer | Public surface | Runtime wiring |
| --- | --- | --- |
| Another backend package in the same process | Explicit package exports for service interfaces, domain models, contracts and, where needed, entity classes | Extension manifest dependency plus Cordis service `provide`/`inject` |
| Portal or Admin client | Realm-owned HTTP endpoint, request schema, response VO and resource code | `ApiRegistry`, realm contribution and authorization; frontend calls the endpoint |
| Pactor page | Page DSL and optionally registered client components, actions and messages | Frontend module in extension manifest; host loads pages and merges client exports |
| App shell | Preset/config and enabled extensions | `loadDeployment`, contribution/component assembly, database and web startup |

An npm export enables an import; it does not install or start a component. A Cordis
service registration does not declare an extension dependency or expose an HTTP API.
An endpoint does not create a page or grant a resource. Wire and validate each
surface used by the consumer.

## Define the domain feature

1. Define ownership, operations, stable resource codes, realm, scope, request and
   response contracts before exposing anything. Add feature directories only as
   needed: `domain/{entity,model,types,constant,status}`, `repository`, `service`,
   and a feature-owned `component.ts` when it owns independent wiring.
2. Choose the entity base for its actual data-scope level (tenant/workspace/project or
   global). Scope columns and query filters derive from inheritance: request-level domain
   data uses `DataRepository` with a branded `VerifiedDataScope`, global tables use
   `globalRepository` with explicit filters, and scope fields are server-assigned. On the
   API, declare `dataScope` on scoped routes. Services receive trusted authorization
   context and enforce business rules; they return domain models, not ORM entities or HTTP
   responses. Keep transport mapping and request validation in the owning realm.
3. Define stable consumer-facing types and operations. Export deliberate contracts
   through package `index.ts` or explicit subpath exports with both ESM runtime and
   declaration paths in `package.json`. Avoid requiring consumers to import `src/`,
   `dist/` internals or a sibling realm package. Export repositories or persistence
   entities only when there is a real supported consumer and scope is explicit.
4. Contribute entities, status codes, messages and migrations using
   `contribute(registrar)`. Entities in the frozen contribution snapshot are added to
   ORM initialization by `packages/core/src/database/component.ts`; migrations still
   run as a separate deployment step. Declare API resources in their owning realm.

Example: `profile-core/src/contact/service/contact.service.ts` implements domain rules;
`profile-core/src/contract/index.ts` exposes shared identifiers, API paths and resource
codes via the package's `./contract` export. `profile-core/src/contributions.ts`
registers the entities and migrations. The existing example exports more internals
from its root; new packages should expose only the surfaces their consumers need.

## Publish and consume the service

In the provider's Cordis component, construct the repository/service in its owning
feature and publish it with `ctx.provide('serviceKey', service)`. Declare the key
statically as `provides` on a `ComlinoComponentDefinition` or `component.provide`
on an extension's default Cordis function. Declare real dependencies with `inject`.
Prefer a named TypeScript service interface when downstream consumers need a stable
contract; type augmentation of `cordis.Context` is optional and should match actual
registration. Return the disposer and clean up owned effects.

For another extension to consume the service:

1. Add a compatible extension dependency in `extension.yaml` and a build/runtime npm
   dependency or peer dependency as appropriate. These are separate dependency graphs.
2. Declare the provider service key in the consumer component's `inject`; obtain it
   from `ctx.get` and type it using the provider's public package export. Use the
   service's public operations and trusted authorization context, not its repository.
3. Limit `targets` to realms supported by both extensions. Do not assume a service is
   present when the provider is disabled, missing, incompatible or targets another
   realm. Required dependencies should fail at resolution/startup rather than silently
   bypass authorization.

The concrete chain is `profile-core/src/component.ts` (`profile` provider),
`profile-core/src/services.ts` (published service shape), and
`profile-portal/src/server/component.ts` (injects `api` and `profile`). The Portal
manifest depends on `example.profile.core`. Admin uses its own adapter and resources.
Group related services under one key only when they are a cohesive component; split
independent features into their own components instead of building a global registry.
The extension manifest selects one component entry per realm (or `shared`); that entry
is a thin composition root, while `src/server/<feature>/component.ts` owns the
feature's service lifecycle and endpoint registration.

## Expose a realm API and UI

Register each operation in the realm's feature endpoint through `ApiRegistry`:
declare method/path, resource access and scope, `dataScope` for tenant/workspace/project
data (or `{ require: 'none', reason }` for deliberate global routes), schemas, status and
OpenAPI metadata. Map request to the shared service and domain model to that realm's VO.
Do not export credentials, raw entities or tenant identifiers as authority; enforce target
IDs, membership and entity data scope server-side. See
`profile-portal/src/server/contact/endpoint/`.
Admin and Portal may share the service while selecting different resources, scope,
request/VO and even entity sets through their composition; never assume identical
contracts merely because the service is shared.

Add the matching realm resource contribution, page access, Pactor datasource/action
and menu. `profile-portal/src/pages/contact/contacts.page.yaml` calls the Portal
endpoint and uses `ContactCard`, which is exported by `src/client/index.tsx`. Module
identity, packed output and host integration follow
[frontend modules](../../cml-page/references/frontend-modules.md). API access is
enforced independently of page visibility and frontend component registration.

## Assemble and verify in an app

Build and package provider and adapter; declare target-specific versions in the
appropriate desired state, resolve dependencies, validate the lock and run migrations.
At startup `loadDeployment` returns `sources`, `components` and `moduleDigests`;
compose them with the realm preset, pass the digest information to the web preset,
and configure database/security. See `apps/{admin,portal}/src/server/app.ts` in the
example. The frontend Vite target must discover the same enabled modules, and the
app sitemap must supply the intended menu; module sitemap menus are ignored. A consumer can also call a
service directly via Cordis when it is in the same trusted process; external clients
use the authorized API, not Cordis context access.

Verify the package from a consumer, not only in its source workspace: compile public
imports and inspect the packed export paths and dependencies. Start the real provider
and consumer together, assert dependency ordering, service availability, target
filtering and cleanup; test failed/missing providers. Exercise authorized and denied
API calls, cross-tenant/session-cookie targets, field/VO projection, and
page/menu/component loading in the appropriate realm. Test schema migrations and frontend build separately from
extension installation and deployment.
