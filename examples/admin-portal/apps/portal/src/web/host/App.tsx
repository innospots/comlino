import { useEffect, useMemo, useState, type ComponentProps } from 'react'
// Base packages only: the `pactor-app` meta package pulls chat/blocks/chart/graph
// component families (and the G6 graph engine) into every build. `Login` is
// registered explicitly below, which is the documented way to add a block.
import { SitemapApp } from '@pactor-app/app'
import { Login } from '@pactor-app/blocks'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'
import { createComlinoHttpAdapter } from './http-adapter'
import { resolveActiveTenant } from './tenant'

/** Stable across renders: the runtime reuses it as a page-factory input. */
const httpAdapter = createComlinoHttpAdapter()

/**
 * Component and action shapes `SitemapApp` accepts.
 *
 * Derived from its props rather than imported: the handler type lives in
 * `@pactor-app/runtime`, which is a transitive dependency — naming it directly
 * would tie this app to a package it does not declare.
 */
type SitemapProps = ComponentProps<typeof SitemapApp>
type AppComponent = NonNullable<SitemapProps['components']>[string]
type AppAction = NonNullable<SitemapProps['actions']>[string]

/**
 * Portal client entry.
 *
 * Two host-specific pieces of wiring, both required by Comlino's security model:
 *
 * 1. **Tenant scope.** Comlino authorizes per tenant. Before the first sitemap
 *    request the active tenant must be known, otherwise the server resolves a
 *    `system` scope, finds no role binding, and returns an empty permission set —
 *    every resource-gated page and menu disappears.
 * 2. **Login block registration.** The login page DSL uses `type: Login`, which
 *    lives in `@pactor-app/blocks` and is not part of the base component
 *    registry, so it is registered here.
 *
 * Everything else (routing, guard, layout chain, page loading, session bridge)
 * is provided by `SitemapApp`.
 */
export function App() {
  const merged = useMemo(
    () => mergeModuleExtensions<AppComponent, AppAction>(moduleExtensions),
    []
  )
  // Resolve the tenant once before mounting; anonymous visitors simply have none.
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void resolveActiveTenant().finally(() => {
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const components = useMemo(() => ({ ...merged.components, Login }), [merged.components])

  if (!ready) return <div className="comlino-loading">加载中…</div>

  return (
    <SitemapApp
      sources={['/api/sitemap']}
      pageEndpoint={(pageId: string) => `/api/pages/${pageId}`}
      httpAdapter={httpAdapter}
      locale="zh-CN"
      defaultLocale="zh-CN"
      loading={<div className="comlino-loading">加载中…</div>}
      renderNotFound={(path) => <div className="comlino-not-found">页面不存在：{path}</div>}
      renderError={(error) => <div className="comlino-error">加载失败：{error.message}</div>}
      components={components}
      actions={merged.actions}
      messages={merged.messages}
    />
  )
}
