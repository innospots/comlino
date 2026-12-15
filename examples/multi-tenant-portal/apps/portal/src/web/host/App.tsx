import { useEffect, useMemo, useState, type ComponentProps } from 'react'
import { SitemapApp } from '@pactor-app/app'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'
import { MultiTenantAuth } from './auth-page.js'
import { MultiTenantNavigation } from './app-navigation.js'
import { createComlinoHttpAdapter } from './http-adapter.js'
import { resolveActiveScope } from './context.js'

const httpAdapter = createComlinoHttpAdapter()

type SitemapProps = ComponentProps<typeof SitemapApp>
type AppComponent = NonNullable<SitemapProps['components']>[string]
type AppAction = NonNullable<SitemapProps['actions']>[string]

export function App() {
  const merged = useMemo(
    () => mergeModuleExtensions<AppComponent, AppAction>(moduleExtensions),
    []
  )
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void resolveActiveScope().finally(() => {
      if (!cancelled) setReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const components = useMemo(
    () => ({
      ...merged.components,
      MultiTenantAuth,
      MultiTenantNavigation
    }),
    [merged.components]
  )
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
