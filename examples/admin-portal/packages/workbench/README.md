# @example/workbench

DSL-only Pactor module. It ships pages and a sitemap, with no client bundle and no
backend component, which demonstrates that a page-only module does not require a
frontend rebuild.

## Install

```bash
pnpm --filter @example/workbench build
pnpm --filter @example/workbench pack
```

Enable it for the portal target in `config/extensions.portal.yaml`, then reference
`example.workbench:dashboard` from the portal app's `sitemap.yaml`.

## Test

```bash
pnpm --filter @example/workbench test
```
