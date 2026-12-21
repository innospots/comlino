import { useEffect, useMemo, type ComponentProps } from 'react'
import { SitemapApp } from '@pactor-app/app'
import { CatalogTree, Login, PermissionGrantPanel } from '@pactor-app/blocks'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'
import { createComlinoHttpAdapter } from './http-adapter'

/** Stable across renders: the runtime reuses it as a page-factory input. */
const httpAdapter = createComlinoHttpAdapter()

const PASSWORD_CHANGE_PATH = '/change-password'

function requiresPasswordChange(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false
  const envelope = body as {
    success?: unknown
    data?: { passwordChangeRequired?: unknown; passwordExpired?: unknown } | null
  }
  return (
    envelope.success === true &&
    envelope.data != null &&
    (envelope.data.passwordChangeRequired === true || envelope.data.passwordExpired === true)
  )
}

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
    () => ({ ...merged.components, Login, CatalogTree, PermissionGrantPanel }),
    [merged.components]
  )

  // A restricted session (provisioned/reset/expired password) is server-side
  // limited to the change-password page; redirect early on full page reloads.
  useEffect(() => {
    let cancelled = false
    void fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((response) => (response.ok ? (response.json() as Promise<unknown>) : undefined))
      .then((body) => {
        if (cancelled || !requiresPasswordChange(body)) return
        if (window.location.pathname === PASSWORD_CHANGE_PATH || window.location.pathname === '/login') return
        window.location.replace(PASSWORD_CHANGE_PATH)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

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
