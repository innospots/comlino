import { useEffect, useMemo, useState, type ComponentProps } from 'react'
import { SitemapApp } from '@pactor-app/app'
import { CatalogTree, Login, PermissionGrantPanel } from '@pactor-app/blocks'
import { moduleExtensions } from 'virtual:comlino-modules'
import { mergeModuleExtensions } from '@comlino/ui-modules'
import { AppearanceSettings } from './appearance-settings.js'
import { AppNavigation } from './app-navigation.js'
import { DEFAULT_LOCALE, hostMessages, isHostLocale, mergeMessages, readStoredLocale, type HostLocale } from '../i18n/index.js'
import { createComlinoHttpAdapter } from './http-adapter.js'

/** Stable across renders: the runtime reuses it as a page-factory input. */
const httpAdapter = createComlinoHttpAdapter()

type SitemapProps = ComponentProps<typeof SitemapApp>
type AppComponent = NonNullable<SitemapProps['components']>[string]
type AppAction = NonNullable<SitemapProps['actions']>[string]

const shellText: Record<HostLocale, { loading: string; notFound: string; error: string }> = {
  'zh-CN': { loading: '加载中…', notFound: '页面不存在', error: '加载失败' },
  'en-US': { loading: 'Loading…', notFound: 'Page not found', error: 'Failed to load' }
}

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

/**
 * Admin client entry.
 *
 * No tenant header: the admin realm authorizes at system scope. The login block
 * and appearance settings are registered explicitly because they are not part of
 * the base component set.
 */
export function App() {
  const merged = useMemo(
    () => mergeModuleExtensions<AppComponent, AppAction>(moduleExtensions),
    []
  )
  const components = useMemo(
    () => ({
      ...merged.components,
      AppNavigation,
      AppearanceSettings,
      Login,
      CatalogTree,
      PermissionGrantPanel
    }),
    [merged.components]
  )
  const messages = useMemo(
    () => mergeMessages(merged.messages, hostMessages),
    [merged.messages]
  )
  const [locale, setLocale] = useState<HostLocale>(() => readStoredLocale())

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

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

  useEffect(() => {
    const onLocale = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail
      if (isHostLocale(next)) setLocale(next)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'pactor.locale' && isHostLocale(event.newValue)) setLocale(event.newValue)
    }
    window.addEventListener('comlino:locale-change', onLocale)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener('comlino:locale-change', onLocale)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const text = shellText[locale] ?? shellText[DEFAULT_LOCALE]

  return (
    <SitemapApp
      sources={['/api/sitemap']}
      pageEndpoint={(pageId: string) => `/api/pages/${pageId}`}
      httpAdapter={httpAdapter}
      locale={locale}
      defaultLocale={DEFAULT_LOCALE}
      messages={messages}
      loading={<div className="comlino-loading">{text.loading}</div>}
      renderNotFound={(path) => <div className="comlino-not-found">{text.notFound}: {path}</div>}
      renderError={(error) => <div className="comlino-error">{text.error}: {error.message}</div>}
      components={components}
      actions={merged.actions}
    />
  )
}
