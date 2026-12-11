import { useMemo, type ComponentProps } from 'react'
import { SitemapApp } from '@pactor-app/app'
import { CatalogTree, Login, PermissionGrantPanel } from '@pactor-app/blocks'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'
import { AppNavigation } from './app-navigation.js'
import { createComlinoHttpAdapter } from './http-adapter.js'

/** Stable across renders: the runtime reuses it as a page-factory input. */
const httpAdapter = createComlinoHttpAdapter()

type SitemapProps = ComponentProps<typeof SitemapApp>
type AppComponent = NonNullable<SitemapProps['components']>[string]
type AppAction = NonNullable<SitemapProps['actions']>[string]

/**
 * Admin client entry.
 *
 * No tenant header: the admin realm authorizes at system scope. The login block
 * is registered explicitly because it is not part of the base component set.
 */
export function App() {
  const merged = useMemo(
    () => mergeModuleExtensions<AppComponent, AppAction>(moduleExtensions),
    []
  )
  const components = useMemo(
    () => ({ ...merged.components, AppNavigation, Login, CatalogTree, PermissionGrantPanel }),
    [merged.components]
  )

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
