# Cordis components and extensions

Use this guide when adding an in-process component or an installable backend
extension. The source contracts are `packages/core/src/runtime/component-definition.ts`,
`packages/core/src/runtime/application.ts` and
`packages/extensions/src/contributions/contribution-loader.ts`.

## Choose the boundary

- A **contribution** declares resources, messages, settings, dictionaries,
  navigation, modules or migrations during startup collection. `contribute(registrar)`
  is side-effect free and may return a promise; it does not open the database, start timers,
  register HTTP handlers or mutate deployment state.
- A **component** executes in the Cordis context after its dependencies are available;
  it creates services, registers endpoints and owns cleanup.
- An **extension** packages contributions and component entries with its manifest,
  targets, dependencies and optional frontend modules. It is trusted in-process code,
  not a sandbox. Core, Portal and Admin can be separate artifacts.

## Component contract

Feature-owned `component.ts` files assemble one cohesive feature. A package-level
factory composes those definitions; it should not contain every feature's setup.
For native application components use `ComlinoComponentDefinition`: `id`, optional
`targets`, `inject`, `provides`, `config` and `priority`, plus `apply(ctx, runtime,
config)`. `inject` names required Cordis services; `provides` declares the keys used
for dependency ordering. Publish them with `ctx.provide` and return its disposer or
another cleanup function. The application wraps `apply` in a Cordis effect, awaits
initialization, propagates startup failure and disposes effects at shutdown.

Installable extension entry points may instead export a default Cordis function.
Declare `component.inject = ['database']` and `component.provide = ['myService']`
on that function when applicable; the extension loader translates these into the
application definition. Merely calling `ctx.provide` does not declare the provider
for startup sorting. See `examples/admin-portal/packages/profile-core/src/component.ts`
and `profile-{portal,admin}/src/server/component.ts`.

```ts
import type { Context } from 'cordis'

export default function component(ctx: Context) {
  const database = ctx.get('database')
  const service = createFeatureService(database) // implement in the owning feature
  return ctx.provide('feature', service)
}
component.inject = ['database']
component.provide = ['feature']
```

The snippet illustrates the lifecycle, not a standalone implementation. Add
Cordis `Context` typing for new public service keys where needed. Declare each actual
dependency; avoid relying on source-array order or undocumented context services.
Return cleanup for timers, listeners and resources, including partial initialization
failures. Register routes through `ApiRegistry` with explicit access, schemas and
realm-specific resource codes; services must not depend on Fastify.

## Packaging and activation

`extension.yaml` points to compiled ESM contribution and component entries, for
example `./dist/server/contributions.js` and `./dist/server/component.js`; component
targets must match the extension target. Dependency edges belong in the manifest,
while Cordis service dependencies belong in `inject`/`provide`. Keep their identities
and built paths consistent. For a working three-package example inspect
`examples/admin-portal/packages/profile-{core,portal,admin}/extension.yaml`.

The installable package has four configuration files with different owners:
`extension.yaml` (identity/targets/entries), `package.json` (npm exports and build),
`pactor.module.json` (module id/basePath/YAML root/client entry) and
`resource-catalog.yaml` (localized resource metadata). Server-side i18n lives in
`resources/i18n/<locale>.json` and is registered from `contributions.ts` with
`registrar.messages('<extension-id>', './resources/i18n')`. Read the canonical contract in
[docs/extension-package.md](../../../docs/extension-package.md) and run
`comlino extension explain <dir>` to inspect cross-file checks.

Build before validating and packing. `loadDeployment` loads the resolved artifacts,
contributions and components; use `verifyLock: true` for deployment startup. Plan is
read-only; apply updates the approved lock and does not migrate, activate or restart.
Run migrations and restart through the deployment workflow, not component `apply`.
For lifecycle commands and integrity details use
[extension reference](../../cml-check/references/extensions.md).

## Verify

Exercise startup with the real preset and extension, service dependency order,
target filtering, shutdown cleanup and startup failure. Test endpoint permissions and
cross-tenant isolation independently. If the extension ships UI, also follow
[frontend modules](../../cml-page/references/frontend-modules.md).
