import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Icon, Menu, RailTooltip, type MenuItem } from '@pactor-app/ui'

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
  children?: NavNode[]
}

interface AppNavigationProps {
  items?: SessionNavItem[]
  className?: string
  onNavigate?: (route: string) => void
  children?: ReactNode
}

function toNode(item: SessionNavItem): NavNode {
  const children = item.children?.map(toNode)
  const leaf = children === undefined || children.length === 0
  return {
    id: item.key,
    label: item.label,
    icon: item.icon,
    route: leaf && item.key.startsWith('/') ? item.key : undefined,
    children
  }
}

function firstRoute(node: NavNode): string | undefined {
  return node.route ?? node.children?.map(firstRoute).find(Boolean)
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

function toMenuItems(items: NavNode[]): MenuItem[] {
  return items.map((item) => ({
    key: item.route ?? item.id,
    label: item.label,
    icon: item.icon,
    children: item.children?.length ? toMenuItems(item.children) : undefined
  }))
}

/**
 * App shell navigation: an icon-only rail plus a permanent secondary menu.
 *
 * Rail click selects a first-level module and navigates to its first page; the
 * module's menu tree stays in the page as a normal column, never as an overlay.
 * Session menus use `key/label/children`, so they are normalized to route-aware
 * nodes before rendering with Pactor Menu.
 */
export function AppNavigation({ items, className, onNavigate, children }: AppNavigationProps) {
  const [activePath, setActivePath] = useState(() =>
    typeof window === 'undefined' ? '/' : window.location.pathname
  )
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const nodes = useMemo(() => (items ?? []).map(toNode), [items])
  const matchedGroup = useMemo(
    () => nodes.find((node) => closestRoute(node, activePath) !== undefined),
    [nodes, activePath]
  )
  const activeGroup = useMemo(() => {
    const selected = nodes.find((node) => node.id === selectedGroupId)
    return selected ?? matchedGroup ?? null
  }, [nodes, matchedGroup, selectedGroupId])
  const selectedKey = useMemo(
    () => closestRoute(activeGroup ?? { id: '', label: '' }, activePath) ?? activePath,
    [activeGroup, activePath]
  )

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
    (route: string | undefined) => {
      if (route === undefined || !route.startsWith('/')) return
      setSelectedGroupId(null)
      setActivePath(route)
      onNavigate?.(route)
    },
    [onNavigate]
  )

  const secondaryItems = useMemo(
    () => (activeGroup?.children ? toMenuItems(activeGroup.children) : []),
    [activeGroup]
  )

  return (
    <div className={['comlino-shell-root', className].filter(Boolean).join(' ')}>
      <aside className="comlino-shell-rail">
        {nodes.map((node) => (
          <RailTooltip key={node.id} label={node.label}>
            <button
              type="button"
              aria-label={node.label}
              aria-current={activeGroup?.id === node.id ? 'page' : undefined}
              className="comlino-shell-rail-item"
              onClick={() => {
                setSelectedGroupId(node.id)
                handleNavigate(firstRoute(node))
              }}
            >
              <Icon name={node.icon ?? 'circle'} size="sm" />
            </button>
          </RailTooltip>
        ))}
      </aside>
      <div className="comlino-shell-body">
        {secondaryItems.length > 0 ? (
          <aside className="comlino-shell-secondary">
            <div className="comlino-shell-secondary-title">{activeGroup?.label}</div>
            <Menu
              items={secondaryItems}
              selectedKey={selectedKey}
              collapsible
              defaultExpandAll
              chevronPlacement="left"
              onSelect={(key) => {
                setSelectedGroupId(null)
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
