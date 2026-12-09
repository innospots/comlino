/**
 * Page DSL access filtering (buttons, actions and fields).
 *
 * A page is authorized as a whole by `WebHostService.page()`; this module then
 * narrows what a specific caller may see *inside* the page:
 *
 * - a node or action may declare `access.requests` (the HTTP calls it fires) or
 *   an explicit `access.resource`; both resolve to the resource the API endpoint
 *   enforces, so hiding a button and calling its endpoint by hand are decided by
 *   one rule;
 * - a node may declare `access.fields`, a whitelist of field names with an
 *   optional per-field resource, applied to table columns and form fields;
 * - the host-only `access` key never reaches the client because Pactor's node
 *   and action schemas are `additionalProperties: false` and would reject the
 *   whole page.
 *
 * Denied nodes are removed (`hidden`, the default), or kept with
 * `props.disabled` / `props.readOnly`. Allowed nodes additionally receive the
 * native Pactor `permission` field so the browser runtime re-checks the same
 * code.
 *
 * This is presentation filtering, never authorization: the API and the data
 * layer still enforce the resource on every request.
 */
import type { AccessPolicy } from '@comlino/service'

/** How a node behaves when its access rule is not satisfied. */
export type NodeDeniedStrategy = 'hidden' | 'disabled' | 'readonly'

/** One field entry in `access.fields`. */
export type FieldAccessEntry =
  | string
  | {
      name: string
      /** Extra resource required to see this field. */
      resource?: string | string[]
      denied?: NodeDeniedStrategy
    }

/** Host-only access declaration attached to a DSL node or action. */
export interface NodeAccessRule {
  /** Explicit resource code(s); all must be held. */
  resource?: string | string[]
  /** Requests the node triggers; each resolves to the resource its route needs. */
  requests?: ReadonlyArray<{ method?: string; url: string }>
  /** Denied behaviour; defaults to `hidden`. */
  denied?: NodeDeniedStrategy
  /** Field whitelist; a declared list means "only these fields are rendered". */
  fields?: ReadonlyArray<FieldAccessEntry>
}

/** Inputs used to evaluate node rules for one request. */
export interface PageFilterContext {
  /** Effective resource codes of the caller in the request scope. */
  permissions: ReadonlySet<string>
  /**
   * Resolve a declared API request to its access policy. Implementations back
   * this with the `ApiRegistry`; an unknown route returns `undefined` and the
   * rule fails closed.
   */
  routeAccess(method: string, path: string): AccessPolicy | undefined
}

/** Result of filtering one page document. */
export interface FilteredPage<T> {
  /** The document with `access` stripped and denied nodes removed. */
  page: T
  /** Number of nodes/fields hidden or disabled by the filter. */
  filtered: number
}

type RecordValue = Record<string, unknown>
const DROPPED = Symbol('dropped')

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Strip origin/query/hash so a declared URL matches a route pattern. */
function routePath(url: string): string {
  const withoutOrigin = url.replace(/^[a-z]+:\/\/[^/]+/i, '')
  const [path] = withoutOrigin.split(/[?#]/)
  return path && path.length > 0 ? path : '/'
}

/** A DSL node (component/reference) or an action carries an access rule. */
function isAccessBearer(node: RecordValue): boolean {
  return typeof node.type === 'string' || typeof node.component === 'string' || typeof node.action === 'string'
}

/** Read a host access rule; `undefined` when the key is absent or malformed. */
export function readNodeAccess(value: unknown): NodeAccessRule | undefined {
  if (!isRecord(value)) return undefined
  const rule: NodeAccessRule = {}
  const resource = value.resource
  if (typeof resource === 'string') rule.resource = resource
  else if (Array.isArray(resource) && resource.every((item) => typeof item === 'string')) {
    rule.resource = resource as string[]
  }
  const requests = value.requests
  if (Array.isArray(requests)) {
    rule.requests = requests.filter(
      (item): item is { method?: string; url: string } => isRecord(item) && typeof item.url === 'string'
    )
  }
  const denied = value.denied
  if (denied === 'hidden' || denied === 'disabled' || denied === 'readonly') rule.denied = denied
  const fields = value.fields
  if (Array.isArray(fields)) {
    rule.fields = fields.filter((item): item is FieldAccessEntry => {
      if (typeof item === 'string') return item.length > 0
      return isRecord(item) && typeof item.name === 'string'
    })
  }
  return Object.keys(rule).length > 0 ? rule : undefined
}

/** Resource codes a rule requires, resolved through the API contracts. */
function requiredResources(rule: NodeAccessRule, context: PageFilterContext): string[] | undefined {
  const required = new Set<string>()
  if (typeof rule.resource === 'string') required.add(rule.resource)
  else for (const code of rule.resource ?? []) required.add(code)
  for (const request of rule.requests ?? []) {
    const policy = context.routeAccess((request.method ?? 'GET').toUpperCase(), routePath(request.url))
    // Unknown route: fail closed instead of rendering an unguarded button.
    if (!policy) return undefined
    if (policy.type === 'public' || policy.type === 'authenticated') continue
    required.add(policy.resource)
  }
  return [...required]
}

function isAllowed(resources: readonly string[], context: PageFilterContext): boolean {
  return resources.every((code) => context.permissions.has(code))
}

function deniedStrategy(rule: NodeAccessRule): NodeDeniedStrategy {
  return rule.denied ?? 'hidden'
}

/** Names a field whitelist keeps, with the per-field denied strategy. */
function resolveFields(rule: NodeAccessRule, context: PageFilterContext): Map<string, NodeDeniedStrategy> {
  const visible = new Map<string, NodeDeniedStrategy>()
  for (const entry of rule.fields ?? []) {
    if (typeof entry === 'string') {
      visible.set(entry, 'hidden')
      continue
    }
    const resources = typeof entry.resource === 'string' ? [entry.resource] : (entry.resource ?? [])
    if (!isAllowed(resources, context)) continue
    visible.set(entry.name, entry.denied ?? 'hidden')
  }
  return visible
}

/** Field a table column renders; `undefined` for index/action columns. */
function columnName(column: unknown): string | undefined {
  if (typeof column === 'string') return column
  if (!isRecord(column)) return undefined
  const dataIndex = column.dataIndex
  return typeof dataIndex === 'string' ? dataIndex : undefined
}

/** Field name a node carries, looking through `Field` wrappers. */
function nodeFieldName(node: RecordValue): string | undefined {
  const props = node.props
  if (isRecord(props)) {
    if (typeof props.name === 'string') return props.name
    if (typeof props.dataIndex === 'string') return props.dataIndex
  }
  const children = node.children
  if (Array.isArray(children)) {
    for (const child of children) {
      if (!isRecord(child)) continue
      const name = nodeFieldName(child)
      if (name) return name
    }
  }
  return undefined
}

/**
 * Collect the HTTP requests an event chain fires.
 *
 * Covers `action: request`, `if` branches and nested sequences, `action: call`
 * references into the page's named `actions`, and any embedded subtree (overlay
 * content, nested children): a dialog's form submits requests too.
 */
function requestsOfActions(value: unknown, named: RecordValue, depth = 0): string[] {
  if (depth > 8 || value === undefined) return []
  if (Array.isArray(value)) return value.flatMap((item) => requestsOfActions(item, named, depth))
  if (!isRecord(value)) return []

  const found: string[] = []
  const params = isRecord(value.params) ? value.params : undefined
  if (value.action === 'request' && typeof params?.url === 'string') {
    const method = typeof params.method === 'string' ? params.method.toUpperCase() : 'GET'
    found.push(`${method} ${routePath(params.url)}`)
  }
  if (value.action === 'call' && typeof params?.action === 'string') {
    const target = named[params.action]
    if (target !== undefined) found.push(...requestsOfActions(target, named, depth + 1))
  }
  // Walk every nested structure: control-flow branches, embedded DSL subtrees
  // and the events of any node found along the way.
  for (const [key, child] of Object.entries(value)) {
    if (key === 'action' || key === 'condition') continue
    if (typeof child === 'object' && child !== null) {
      found.push(...requestsOfActions(child, named, depth + 1))
    }
  }
  return found
}

/** Whether every request in a list is callable by the caller. */
function requestsAllowed(requests: readonly string[], context: PageFilterContext): boolean {
  for (const request of requests) {
    const [method, ...rest] = request.split(' ')
    const policy = context.routeAccess(method!, rest.join(' '))
    if (!policy) return false
    if (policy.type === 'public' || policy.type === 'authenticated') continue
    if (!context.permissions.has(policy.resource)) return false
  }
  return true
}

/**
 * Filter a page document for one caller.
 *
 * Walks the body, page-level `components`/`actions`, data sources and every
 * event action list. Denied nodes and actions are removed or annotated, and the
 * host-only `access` key is stripped before the document is serialized.
 */
export function filterPage<T>(page: T, context: PageFilterContext): FilteredPage<T> {
  let filtered = 0
  // Named actions resolve `call` references; read once so the walk stays linear.
  const namedActions = isRecord(page) && isRecord((page as RecordValue).actions)
    ? ((page as RecordValue).actions as RecordValue)
    : {}

  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      const items: unknown[] = []
      for (const item of value) {
        const walked = visit(item)
        if (walked !== DROPPED) items.push(walked)
      }
      return items
    }
    if (!isRecord(value)) return value

    // Recurse first; a denied parent drops its (already filtered) subtree.
    const output: RecordValue = {}
    for (const [key, child] of Object.entries(value)) {
      if (key === 'access') continue
      if (key === 'events' && isRecord(child)) {
        const events: RecordValue = {}
        for (const [event, actions] of Object.entries(child)) {
          const walked = visit(actions)
          if (walked !== DROPPED) events[event] = walked
        }
        output[key] = events
        continue
      }
      const walked = visit(child)
      // A dropped child key must disappear entirely, not become a symbol value;
      // `body` dropping is what removes a page whose root node was denied.
      if (walked !== DROPPED) output[key] = walked
    }

    const rule = readNodeAccess(value.access)
    // The host-only `access` key is never serialized: Pactor's node/action
    // schemas are `additionalProperties: false`. Only nodes and actions act on
    // it; elsewhere it is dropped without effect.
    if (!rule || !isAccessBearer(value)) {
      return dropDeniedEvents(value, output, namedActions, context, () => {
        filtered += 1
      })
    }

    const resources = requiredResources(rule, context)
    if (resources === undefined || !isAllowed(resources, context)) {
      filtered += 1
      const strategy = deniedStrategy(rule)
      if (strategy === 'hidden') return DROPPED
      const props = isRecord(output.props) ? { ...output.props } : {}
      props.disabled = true
      if (strategy === 'readonly') props.readOnly = true
      output.props = props
      return output
    }
    if (rule.fields && rule.fields.length > 0) {
      const visible = resolveFields(rule, context)
      const props = isRecord(output.props) ? { ...output.props } : {}
      if (Array.isArray(props.columns)) {
        const kept: unknown[] = []
        for (const column of props.columns as unknown[]) {
          const name = columnName(column)
          if (name === undefined || visible.has(name)) kept.push(column)
          else filtered += 1
        }
        props.columns = kept
        output.props = props
      }
      if (Array.isArray(output.children)) {
        output.children = output.children.filter((child) => {
          if (!isRecord(child)) return true
          const name = nodeFieldName(child)
          if (name === undefined || visible.has(name)) return true
          filtered += 1
          return false
        })
      }
    }

    if (resources.length > 0 && output.permission === undefined) {
      // Defence in depth: the client permission store holds the same codes.
      output.permission =
        resources.length === 1 ? resources[0] : { code: resources, denied: deniedStrategy(rule) }
    }
    return dropDeniedEvents(value, output, namedActions, context, () => {
      filtered += 1
    })
  }

  const filteredPage = visit(page) as T
  // Page-level data sources are requests too. A data source the caller could not
  // call is dropped rather than left to fail at runtime: the API would refuse it
  // anyway, and the browser should not fire a request it knows is denied.
  const withSources = dropDeniedDataSources(filteredPage, context)
  filtered += withSources.removed
  return { page: ensureRenderableRoot(withSources.page), filtered }
}

/**
 * Keep the document valid when the root node itself was denied.
 *
 * Pactor requires a `body` node; a page whose entire content was filtered out
 * renders an empty shell instead of failing DSL validation with a 500.
 */
function ensureRenderableRoot<T>(page: T): T {
  if (!isRecord(page)) return page
  const record = page as RecordValue
  if (isRecord(record.body) || Array.isArray(record.body)) return page
  return { ...record, body: { type: 'Page' } } as T
}

/**
 * Remove event handlers whose request chain the caller cannot run.
 *
 * Requests are collected from the *source* node, not the already-filtered copy:
 * filtering runs bottom-up, so an inner modal's denied submit would otherwise be
 * erased before the button that opens it is judged.
 *
 * A Button only exists to fire its handlers, so a denied handler takes the whole
 * control with it — an enabled button whose click always 403s is broken UI, and
 * the Java implementation removes it for the same reason. A Form is kept but
 * disabled; a container keeps its remaining (safe) handlers.
 */
function dropDeniedEvents(
  source: RecordValue,
  node: RecordValue,
  namedActions: RecordValue,
  context: PageFilterContext,
  onRemoved: () => void
): unknown {
  if (!isRecord(source.events) || !isRecord(node.events)) return node
  const isButton = node.type === 'Button'
  const isForm = node.type === 'Form'
  const events: RecordValue = {}
  let removedEvents = 0
  for (const [event, actions] of Object.entries(node.events)) {
    const requests = requestsOfActions(source.events[event], namedActions)
    if (requests.length === 0 || requestsAllowed(requests, context)) {
      events[event] = actions
      continue
    }
    removedEvents += 1
    if (isButton) {
      onRemoved()
      return DROPPED
    }
  }
  if (removedEvents === 0) return node
  onRemoved()
  if (isForm) {
    // Keep the form visible/readable but unable to submit the denied action.
    const props = isRecord(node.props) ? { ...node.props } : {}
    props.disabled = true
    return { ...node, props, events }
  }
  return { ...node, events }
}

/**
 * Remove `http` data sources whose route the caller cannot call.
 *
 * Runs after node filtering so the document shape is already normalized. Any
 * data source with an unresolvable route is removed (fail closed): an unknown
 * endpoint must never be requested on behalf of an unprivileged caller.
 */
function dropDeniedDataSources<T>(page: T, context: PageFilterContext): { page: T; removed: number } {
  if (!isRecord(page) || !isRecord(page.dataSources)) return { page, removed: 0 }
  let removed = 0
  const kept: RecordValue = {}
  for (const [name, value] of Object.entries(page.dataSources)) {
    const source = isRecord(value) ? value : undefined
    const request = isRecord(source?.request) ? source.request : undefined
    const url = typeof request?.url === 'string' ? request.url : undefined
    if (source?.type !== 'http' || url === undefined) {
      kept[name] = value
      continue
    }
    const method = typeof request?.method === 'string' ? request.method.toUpperCase() : 'GET'
    const policy = context.routeAccess(method, routePath(url))
    if (!policy) {
      removed += 1
      continue
    }
    if (policy.type === 'public' || policy.type === 'authenticated') {
      kept[name] = value
      continue
    }
    if (!context.permissions.has(policy.resource)) {
      removed += 1
      continue
    }
    kept[name] = value
  }
  return { page: { ...page, dataSources: kept } as T, removed }
}
