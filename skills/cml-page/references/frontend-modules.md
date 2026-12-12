# Frontend module development and packaging

Use this guide for a Pactor module, its React client extension or the Vite host.
For DSL syntax use the available `pactor-dsl` skill; Comlino's integration and
authorization rules below remain authoritative for this host.

The complete four-file package contract is
[docs/extension-package.md](../../../docs/extension-package.md). In short:

- `extension.yaml` owns extension identity, targets, backend entries and the
  `frontend.modules` reference.
- `package.json` owns the npm package name, version, exports (`./manifest`,
  `./client`, `./styles.css`) and build scripts.
- `pactor.module.json` owns the Pactor module id, non-root `basePath`, `yamlRoot`,
  `sitemap`, optional `clientEntry` and public assets.
- `resource-catalog.yaml` owns localized resource metadata; it is not authorization.

Run `comlino extension explain <dir>` to inspect these files and cross-file checks.

## Internationalization

- Server messages: `<extension>/resources/i18n/<locale>.json`, registered in
  `src/server/contributions.ts` with
  `registrar.messages('<extension-id>', './resources/i18n')`.
- Module client messages: `src/client/<feature>/<feature>.messages.ts`, exported by the
  feature and aggregated into `src/client/index.tsx` as `extensions.messages`.
- App shell messages: `apps/<realm>/src/web/i18n/<locale>.ts` (or a host messages file),
  merged with module messages and passed to `SitemapApp messages`.
- Page props use `"${t('key')}"`; custom components read
  `useOptionalRenderer().context.i18n.t()`. Author-time `$i18n` objects are not resolved
  by the client runtime, so do not use them in ordinary client props.
- Locale change rebuilds page runtimes; module code must not mutate the global locale.

## Ownership and layout

Apps own realm shell, login, layout and the application's menu entries. Shared domain
code lives in a core package; Portal and Admin own independent endpoint and page
adapters and do not import each other. A Pactor module groups pages and optional
client code by feature. A working example is
`examples/admin-portal/packages/profile-portal/`:

```text
extension.yaml                 # extension identity, target and frontend module
pactor.module.json              # Pactor id, basePath, yamlRoot, sitemap, clientEntry
src/pages/<feature>/*.page.yaml
src/pages/sitemap.yaml         # module page declarations
src/client/<feature>/          # optional components, actions, messages, styles
src/client/index.tsx           # aggregate extensions export
public/                        # optional module assets
```

The Pactor module ID, manifest module ID and resulting packed `manifest.id` must
agree; the npm package name is a separate identifier and need not equal the ID.
`examples/admin-portal/packages/workbench/` demonstrates a DSL-only module with no
client entry. Do not add a client bundle when no custom components/actions are needed.

## Build and publish

`pactor module build` reads `pactor.module.json` and produces `dist-module/manifest.json`,
`dsl/` and, when declared, `client/` and assets. Inspect the produced manifest and
package tarball: package `files` must include the extension manifest and built outputs;
`exports['./manifest']` must point to the built manifest, and a client module must
export `./client` (and `./styles.css` only if it exists). The client's named
`extensions` export contains `components`, `actions` and `messages`; register each
actual feature from its own directory. Shared React/Pactor dependencies should be
compatible with the host and deduplicated. Client code must not import server-only
modules, `@comlino/*` backend internals or Node APIs.

`examples/admin-portal/scripts/pack-module.mjs` is an example of resolving workspace
and catalog dependency protocols into consumer-installable versions. Inspect its
assumptions before reuse; do not publish `link:` dependencies or unresolved catalogs.
Distinguish a Pactor module build and npm package from `comlino extension pack`:
the latter packages the Comlino extension artifact used by install/plan/apply.

## Host integration

The realm Vite config calls `comlinoModules({ workspaceRoot, extensionsFile, target })`.
The plugin discovers enabled target-compatible modules and emits
`virtual:comlino-modules`, whose `moduleExtensions` are merged with
`mergeModuleExtensions` and passed into the Pactor host. Inspect
`examples/admin-portal/apps/admin/vite.config.ts` and `src/web/host/App.tsx`.
An extension's frontend declaration also reaches the server contribution snapshot;
the server loads page YAML independently. YAML-only modules without `./client` are
skipped by client discovery but their pages can still load server-side. A declared
client export with no built file is a build error, not a YAML-only module.

Menus are defined only in the application sitemap. A module sitemap declares page
routes; its `menus` are ignored. Reference the actual loaded page ID from the app
menu; packed page IDs are namespaced and routes use the module base path. Page access and each API remain
independently authorized; a filtered menu is not a security boundary. Changes to
client extension code or module selection require a host rebuild; inspect digest and
module mismatch diagnostics instead of assuming a running bundle updated itself.

## Verify

Build each module and host for the intended realm; inspect exports, package contents,
manifest IDs and target filtering. Test YAML-only and client-bearing modules, page
loading, menu visibility and independent API/page denial. Exercise real component
events and request payloads in a browser, including a user without the write grant.
Use `packages/ui-modules/test`, `packages/web/test` and the relevant example tests.
