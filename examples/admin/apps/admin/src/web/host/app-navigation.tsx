import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Navigation, type NavigationProps } from '@pactor-app/ui'

/** Session menu shape emitted by the Pactor sitemap session bridge. */
interface SessionNavItem {
  key: string
  label: string
  icon?: string
  disabled?: boolean
  children?: SessionNavItem[]
}

interface AppNavigationProps {
  items?: SessionNavItem[]
  navigation?: NavigationProps['navigation']
  className?: string
  onNavigate?: (route: string) => void
  children?: ReactNode
}

function toNavigationItems(items: SessionNavItem[]): NonNullable<NavigationProps['items']> {
  return items.map((item) => {
    const leaf = item.children === undefined || item.children.length === 0
    const routed = item.key.startsWith('/')
    return {
      id: item.key,
      type: leaf ? 'item' : 'module',
      label: item.label,
      icon: item.icon,
      disabled: item.disabled,
      route: leaf && routed ? item.key : undefined,
      defaultRoute: !leaf && routed ? item.key : undefined,
      children: !leaf && item.children ? toNavigationItems(item.children) : undefined
    }
  })
}

/**
 * Adapts the Pactor session menu tree to the Navigation surface.
 *
 * Session items carry `key` (path or menu id) while Navigation expects `route`
 * and `id`; the mapping keeps groups non-navigable so a rail click opens the
 * secondary tree instead of leaving the current page.
 */
export function AppNavigation({
  items,
  navigation,
  className,
  onNavigate,
  children
}: AppNavigationProps) {
  const [activePath, setActivePath] = useState(() =>
    typeof window === 'undefined' ? '/' : window.location.pathname
  )
  const mapped = useMemo(() => toNavigationItems(items ?? []), [items])

  useEffect(() => {
    const sync = () => setActivePath(window.location.pathname)
    // Pactor emits this after its own pushState navigation; keep the rail
    // highlight in sync with page actions as well as browser back/forward.
    window.addEventListener('popstate', sync)
    window.addEventListener('pactor:sitemap-navigate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      window.removeEventListener('pactor:sitemap-navigate', sync)
    }
  }, [])

  const handleNavigate = useCallback(
    ({ route }: { route: string }) => {
      if (!route.startsWith('/')) return
      setActivePath(route)
      onNavigate?.(route)
    },
    [onNavigate]
  )

  return (
    <Navigation
      items={mapped}
      navigation={navigation}
      activePath={activePath}
      onNavigate={handleNavigate}
      className={className}
    >
      {children}
    </Navigation>
  )
}
