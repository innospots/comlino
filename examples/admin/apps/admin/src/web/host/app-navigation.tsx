import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon, Menu, RailTooltip, UserMenu, type MenuItem } from '@pactor-app/ui'
import { withCsrfHeader } from '@comlino/ui-modules'

/** Session menu shape emitted by the Pactor sitemap session bridge. */
interface SessionNavItem {
  key: string
  label: string
  icon?: string
  disabled?: boolean
  children?: SessionNavItem[]
}

interface NavNode {
  id: string
  label: string
  icon?: string
  route?: string
  disabled?: boolean
  children?: NavNode[]
}

interface SessionUser {
  id?: string
  name?: string
  email?: string
}

type UserStatus = 'available' | 'busy' | 'away'

interface AppNavigationProps {
  items?: SessionNavItem[]
  user?: SessionUser
  brandTitle?: string
  className?: string
  onNavigate?: (route: string) => void
  children?: ReactNode
}

const ACCOUNT_ITEMS = [
  { label: '外观与主题', value: '/settings/appearance', icon: 'palette' },
  { label: '用户账号', value: '/admin/users', icon: 'users' },
  { label: '登录审计', value: '/audit/logins', icon: 'history' }
] as const

const USER_STATUS_STORAGE_KEY = 'comlino.user-status'

function toNode(item: SessionNavItem): NavNode {
  const children = item.children?.map(toNode)
  const leaf = children === undefined || children.length === 0
  return {
    id: item.key,
    label: item.label,
    ...(item.icon !== undefined ? { icon: item.icon } : {}),
    ...(leaf && item.key.startsWith('/') ? { route: item.key } : {}),
    ...(item.disabled === true ? { disabled: true } : {}),
    ...(children !== undefined && children.length > 0 ? { children } : {})
  }
}

function closestRoute(node: NavNode, path: string): string | undefined {
  if (node.route !== undefined && (path === node.route || path.startsWith(`${node.route}/`))) {
    return node.route
  }
  let best: string | undefined
  for (const child of node.children ?? []) {
    const route = closestRoute(child, path)
    if (route !== undefined && (best === undefined || route.length > best.length)) best = route
  }
  return best
}

function toMenuItems(nodes: NavNode[]): MenuItem[] {
  return nodes.map((node) => ({
    key: node.route ?? node.id,
    label: node.label,
    icon: node.icon,
    disabled: node.disabled,
    children: node.children?.length ? toMenuItems(node.children) : undefined
  }))
}

/**
 * App shell navigation: an icon-only rail plus an in-page secondary menu.
 *
 * Pactor's `Navigation` rail opens its secondary tree as an overlay. This app
 * deliberately keeps the secondary tree inside the page: clicking a primary
 * module only switches which module's menu is shown, and the user then selects a
 * page from that column. Session menus use `key/label/children`, so they are
 * normalized to route-aware nodes before rendering with Pactor Menu.
 */
export function AppNavigation({ items, user, brandTitle, className, onNavigate, children }: AppNavigationProps) {
  const [activePath, setActivePath] = useState(() =>
    typeof window === 'undefined' ? '/' : window.location.pathname
  )
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null)
  const [status, setStatus] = useState<UserStatus>(() => {
    if (typeof window === 'undefined') return 'available'
    const stored = window.localStorage.getItem(USER_STATUS_STORAGE_KEY)
    return stored === 'available' || stored === 'busy' || stored === 'away' ? stored : 'available'
  })
  const nodes = useMemo(() => (items ?? []).map(toNode), [items])
  const matchedModule = useMemo(
    () => nodes.find((node) => closestRoute(node, activePath) !== undefined),
    [nodes, activePath]
  )
  const activeModule = useMemo(() => {
    const selected = nodes.find((node) => node.id === selectedModuleId)
    return selected ?? matchedModule ?? nodes[0] ?? null
  }, [nodes, matchedModule, selectedModuleId])
  const selectedKey = useMemo(
    () => (activeModule === null ? activePath : closestRoute(activeModule, activePath) ?? activePath),
    [activeModule, activePath]
  )

  useEffect(() => {
    const sync = () => {
      setActivePath(window.location.pathname)
      setSelectedModuleId(null)
    }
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
    (route: string | undefined) => {
      if (route === undefined || !route.startsWith('/')) return
      setActivePath(route)
      onNavigate?.(route)
    },
    [onNavigate]
  )

  const handlePrimary = useCallback(
    (node: NavNode) => {
      if (node.children !== undefined && node.children.length > 0) {
        // Only switch the in-page secondary menu; navigation happens when the
        // user selects a page from that column.
        setSelectedModuleId(node.id)
        return
      }
      setSelectedModuleId(null)
      handleNavigate(node.route)
    },
    [handleNavigate]
  )

  const secondaryItems = useMemo(
    () => (activeModule?.children === undefined ? [] : toMenuItems(activeModule.children)),
    [activeModule]
  )

  const handleStatusChange = useCallback((next: UserStatus) => {
    setStatus(next)
    try {
      window.localStorage.setItem(USER_STATUS_STORAGE_KEY, next)
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }, [])

  const handleSignOut = useCallback(async () => {
    try {
      const request = withCsrfHeader({ method: 'POST', headers: {} as Record<string, string> })
      await fetch('/api/auth/logout', { ...request, credentials: 'include' })
    } finally {
      window.location.assign('/login')
    }
  }, [])

  return (
    <div className={['comlino-shell-root', className].filter(Boolean).join(' ')}>
      <aside className="comlino-shell-rail" aria-label={brandTitle ?? '主导航'}>
        {nodes.map((node) => (
          <RailTooltip key={node.id} label={node.label}>
            <button
              type="button"
              aria-label={node.label}
              aria-current={activeModule?.id === node.id ? 'page' : undefined}
              className="comlino-shell-rail-item"
              onClick={() => handlePrimary(node)}
            >
              <Icon name={node.icon ?? 'circle'} size="sm" />
            </button>
          </RailTooltip>
        ))}
        <div className="comlino-shell-rail-footer">
          <UserMenu
            user={{
              name: user?.name ?? user?.id ?? 'Admin',
              email: user?.email ?? user?.id ?? '',
              plan: 'Admin'
            }}
            items={[...ACCOUNT_ITEMS]}
            status={status}
            onStatusChange={handleStatusChange}
            showTheme={false}
            showLanguage={false}
            showName={false}
            align="start"
            side="right"
            onSelect={(value) => handleNavigate(value)}
            onSignOut={handleSignOut}
            signOutKeys={['⇧', '⌘', 'Q']}
          />
        </div>
      </aside>
      <div className="comlino-shell-body">
        {activeModule !== null && secondaryItems.length > 0 ? (
          <aside className="comlino-shell-secondary" aria-label={`${activeModule.label}导航`}>
            <div className="comlino-shell-secondary-title">{activeModule.label}</div>
            <Menu
              items={secondaryItems}
              selectedKey={selectedKey}
              collapsible
              defaultExpandAll
              chevronPlacement="left"
              onSelect={(key) => {
                setSelectedModuleId(null)
                handleNavigate(key)
              }}
            />
          </aside>
        ) : null}
        <main className="comlino-shell-main">{children}</main>
      </div>
    </div>
  )
}
