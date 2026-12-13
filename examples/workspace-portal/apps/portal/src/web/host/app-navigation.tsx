import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { Navigation, type NavigationUserMenuConfig } from '@pactor-app/ui'
import { withCsrfHeader } from '@comlino/ui-modules'

/** Session menu shape emitted by the Pactor sitemap session bridge. */
interface SessionNavItem {
  key: string
  label: string
  icon?: string
  disabled?: boolean
  children?: SessionNavItem[]
}

interface SessionUser {
  id?: string
  name?: string
  email?: string
}

interface WorkspaceNavigationProps {
  items?: SessionNavItem[]
  user?: SessionUser
  brandTitle?: string
  className?: string
  onNavigate?: (route: string) => void
  children?: ReactNode
}

/** Account routes live behind the user menu, not in the rail's primary tree. */
const ACCOUNT_ITEMS = [
  { label: '个人资料', value: '/account', icon: 'user-round' },
  { label: '登录会话', value: '/account/sessions', icon: 'history' },
  { label: '个人偏好', value: '/account/preferences', icon: 'settings' }
] as const

type NavigationItems = NonNullable<ComponentProps<typeof Navigation>['items']>
type NavigationSettings = NonNullable<ComponentProps<typeof Navigation>['navigation']>

const NAVIGATION: NavigationSettings = {
  layout: 'rail',
  rail: {
    variant: 'full-height',
    item: { display: 'icon' }
  },
  interaction: {
    trigger: 'hover',
    // The rail variant's `expand-primary` target is the rail surface itself, so
    // hovering widens the rail into its full-height label form. Parent items get
    // a defaultRoute below, which keeps the click actionable.
    behavior: 'expand-primary',
    openDelay: 120,
    closeDelay: 220,
    overlay: { size: 'md' }
  },
  primaryPanel: {
    width: '264px',
    item: { display: 'icon-label', direction: 'vertical' }
  },
  secondaryPanel: {
    variant: 'full-height',
    width: '280px',
    presentation: 'tree'
  },
  appearance: {
    activeStyle: 'soft',
    density: 'normal',
    iconScope: 'all',
    background: 'surface'
  },
  responsive: {
    mobile: 'drawer',
    tablet: true
  }
}

function firstLeafRoute(item: SessionNavItem): string | undefined {
  if (item.key.startsWith('/')) return item.key
  for (const child of item.children ?? []) {
    const route = firstLeafRoute(child)
    if (route !== undefined) return route
  }
  return undefined
}

function toNavigationItems(items: SessionNavItem[]): NavigationItems {
  return items.map((item) => {
    const children = item.children === undefined ? undefined : toNavigationItems(item.children)
    const leaf = children === undefined || children.length === 0
    const defaultRoute = leaf ? undefined : firstLeafRoute(item)
    return {
      id: item.key,
      type: leaf ? 'item' : 'module',
      label: item.label,
      ...(item.icon === undefined ? {} : { icon: item.icon }),
      ...(leaf && item.key.startsWith('/') ? { route: item.key } : {}),
      ...(defaultRoute === undefined ? {} : { defaultRoute }),
      ...(item.disabled === true ? { disabled: true } : {}),
      ...(children !== undefined && children.length > 0 ? { children } : {})
    }
  })
}

/**
 * Workspace shell navigation.
 *
 * Pactor owns the rail, the hover-expanded primary panel and the account menu.
 * This wrapper only maps the session menu contract (`key/label/children`) to
 * Pactor's navigation items and keeps the active path in sync with in-app
 * navigation.
 */
export function WorkspaceNavigation({
  items,
  user,
  brandTitle,
  className,
  onNavigate,
  children
}: WorkspaceNavigationProps) {
  const [activePath, setActivePath] = useState(() =>
    typeof window === 'undefined' ? '/' : window.location.pathname
  )
  const navigationItems = useMemo(() => toNavigationItems(items ?? []), [items])

  const userMenu = useMemo<NavigationUserMenuConfig>(
    () => ({
      user: {
        name: user?.name ?? user?.id ?? 'Member',
        email: user?.email ?? '',
        plan: 'Workspace'
      },
      items: [...ACCOUNT_ITEMS],
      defaultStatus: 'available',
      defaultTheme: 'system',
      showTheme: true,
      showLanguage: false,
      showName: false,
      align: 'start',
      side: 'right'
    }),
    [user]
  )

  useEffect(() => {
    const sync = (): void => setActivePath(window.location.pathname)
    window.addEventListener('popstate', sync)
    window.addEventListener('pactor:sitemap-navigate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('pactor:sitemap-navigate', sync)
    }
  }, [])

  const handleNavigate = useCallback(
    (route: string): void => {
      if (!route.startsWith('/')) return
      setActivePath(route)
      onNavigate?.(route)
    },
    [onNavigate]
  )

  const handleSignOut = useCallback(async (): Promise<void> => {
    try {
      const request = withCsrfHeader({ method: 'POST', headers: {} as Record<string, string> })
      await fetch('/api/auth/logout', { ...request, credentials: 'include' })
    } finally {
      window.location.assign('/login')
    }
  }, [])

  return (
    <Navigation
      brand={{ title: brandTitle ?? 'Workspace Portal' }}
      items={navigationItems}
      navigation={NAVIGATION}
      activePath={activePath}
      userMenu={userMenu}
      className={['comlino-shell-root', className].filter(Boolean).join(' ')}
      onNavigate={({ route }) => handleNavigate(route)}
      onUserMenuSelect={handleNavigate}
      onUserMenuSignOut={handleSignOut}
    >
      <div className="comlino-shell-content">{children}</div>
    </Navigation>
  )
}
