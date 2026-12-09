/**
 * Declared API registry and route contracts.
 *
 * Every business route is declared here before the HTTP adapter starts. The registry
 * validates access policies, normalized paths, duplicate ids/paths and freezes the
 * route set before listen. Business code never registers Fastify routes directly.
 */
import { SCOPE_TYPES as BASE_SCOPE_TYPES, CommonCodes, ValidationError } from '@comlino/base'
import type { AuthorizationContext, Principal, RequestContext, ScopeType } from '@comlino/base'

/** Supported HTTP methods for declared routes. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS'

/** Mandatory access declaration for a route. */
export type AccessPolicy =
  | { type: 'public' }
  | { type: 'authenticated' }
  | { type: 'resource'; resource: string; scope: ScopeType }
  | { type: 'service'; resource: string }
  | { type: 'internal'; resource: string }

/** Audit metadata collected by the HTTP adapter for a route. */
export interface AuditDeclaration {
  action: string
  resource: string
  descriptionKey?: string
  /** Path expression such as `params.id` or `body.id`. */
  targetId?: string
  captureFields?: ReadonlyArray<string>
  recordFailure?: boolean
  /** Critical security operations fail closed when audit persistence fails. */
  critical?: boolean
}

/** JSON Schemas used for params, query, body, headers and response. */
export interface RouteSchema {
  /** JSON Schema for the parsed JSON body. */
  body?: unknown
  /** JSON Schema for query parameters (HTTP values are strings). */
  querystring?: unknown
  /** JSON Schema for path parameters. */
  params?: unknown
  /** JSON Schema for lower-cased request headers. */
  headers?: unknown
  /** Response schema used by OpenAPI; not enforced at runtime. */
  response?: unknown
}

/** Handler request after context/authorization/validation. */
export interface RouteRequest<Q = unknown, B = unknown, P = unknown> {
  /** Authenticated request context with trusted scope. */
  context: RequestContext
  /** Present for resource/service/internal routes after authorization. */
  authorization?: AuthorizationContext
  /** Validated query object. */
  query: Q
  /** Validated JSON body. */
  body: B
  /** Validated path params. */
  params: P
  /** Validated (or raw) request headers. */
  headers: Record<string, string | string[] | undefined>
  /** Aborted when the client disconnects. */
  signal: AbortSignal
  requestId: string
  /** Raw transport request for multipart/download adapters only. */
  raw?: unknown
}

/** How the handler result is written to the HTTP response. */
export type ResponseMode = 'result' | 'native' | 'stream' | 'sse'

/** A declared API route and its access/schema/audit contract. */
export interface RouteDefinition<Q = unknown, B = unknown, P = unknown, R = unknown> {
  /** Stable API id, e.g. `crm.customer.list`. */
  id: string
  method: HttpMethod
  path: string
  summary?: string
  tags?: ReadonlyArray<string>
  /** Mandatory authentication/authorization policy. */
  access: AccessPolicy
  /** Request/response contracts; request schemas are enforced before the handler. */
  schema?: RouteSchema
  audit?: AuditDeclaration
  /** How the handler result is serialized. */
  responseMode?: ResponseMode
  /** Maximum request body size in bytes for this route. */
  bodyLimit?: number
  /** Marks framework system routes (health/docs) that are not under /api. */
  system?: boolean
  /** Success status for result mode (default 200; use 201 for creation). */
  successStatus?: number
  /**
   * Response fields that are secrets *by design*, such as a token the route just
   * minted and will never return again.
   *
   * The response boundary omits secret-shaped names (`token`, `secretHash`, …) to
   * catch accidental leakage. A route that deliberately hands out a credential has
   * to name the field, otherwise the value is dropped and the feature breaks.
   * Everything not named here is still omitted.
   */
  exposeSecretFields?: ReadonlyArray<string>
  /** Handler runs only after authentication, authorization and schema validation. */
  handler: (request: RouteRequest<Q, B, P>) => unknown | Promise<unknown>
}

/** A matched route plus extracted path params. */
export interface RouteMatch {
  route: RouteDefinition
  params: Record<string, string>
}

const METHOD_PATTERN = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/
const RESOURCE_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*:[a-z][a-z0-9-]*$/
const SCOPE_TYPES = new Set(BASE_SCOPE_TYPES)
const PATH_PARAM = /:([^/]+)/g

/** Normalize a declared path and reject query/hash fragments. */
export function normalizePath(path: string): string {
  if (!path.startsWith('/')) throw new Error(`Route path must start with /: ${path}`)
  if (path.includes('?') || path.includes('#')) throw new Error(`Route path must not contain query/hash: ${path}`)
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1)
  return path
}

function paramNames(path: string): string[] {
  return [...path.matchAll(PATH_PARAM)].map((match) => match[1]!)
}

/**
 * Declared API registry. Every business route must be registered here before
 * the HTTP adapter starts; Fastify is never used directly for business routes.
 */
export class ApiRegistry {
  private readonly routes = new Map<string, RouteDefinition>()
  private readonly paths = new Map<string, RouteDefinition>()
  private frozen = false

  /** Register a declared route; duplicate id/method+path or invalid access fails. */
  register<Q = unknown, B = unknown, P = unknown, R = unknown>(definition: RouteDefinition<Q, B, P, R>): void {
    this.assertOpen()
    this.validate(definition)
    const route = { ...definition, path: normalizePath(definition.path) } as RouteDefinition
    const key = `${route.method} ${route.path}`
    const existing = this.paths.get(key)
    if (existing) {
      throw new Error(`Duplicate API route ${key} (${existing.id} and ${route.id})`)
    }
    this.routes.set(route.id, route)
    this.paths.set(key, route)
  }

  /** Register a system route (health/docs/static) with an explicit policy. */
  registerSystem<Q, B, P, R>(definition: RouteDefinition<Q, B, P, R>): void {
    this.register({ ...definition, system: true } as RouteDefinition<Q, B, P, R>)
  }

  /** List routes in registration order. */
  list(): ReadonlyArray<RouteDefinition> {
    return [...this.routes.values()]
  }

  find(id: string): RouteDefinition | undefined {
    return this.routes.get(id)
  }

  match(method: string, path: string): RouteMatch | undefined {
    const normalizedMethod = method.toUpperCase()
    const normalizedPath = normalizePath(path)
    let best: { route: RouteDefinition; params: Record<string, string> } | undefined
    for (const route of this.routes.values()) {
      if (route.method !== normalizedMethod) continue
      const params = matchPath(route.path, normalizedPath)
      // A literal segment beats a parameter: `/api/iam/roles/options` is the
      // options route, not `roles/:id` with id=options. Registration order must
      // not decide this, or the same URL would resolve differently depending on
      // which domain happened to declare its route first.
      if (params && (best === undefined || moreSpecific(route.path, best.route.path))) {
        best = { route, params }
      }
    }
    return best
  }

  /**
   * Access policy declared for a concrete request.
   *
   * Pages declare which requests their buttons/actions fire; the host resolves
   * each one back to the API contract so a button is gated by exactly the
   * resource its endpoint requires.
   *
   * A declared URL may embed DSL expressions (`/api/x/${row.id}/disable`), so
   * expression segments act as wildcards on either side. An unknown route
   * returns `undefined` and the caller must fail closed.
   */
  accessOf(method: string, path: string): AccessPolicy | undefined {
    const normalizedMethod = method.toUpperCase()
    // Callers pass the URL a page declared, so strip origin/query/hash first and
    // treat a DSL expression segment as a wildcard parameter.
    const bare = path.replace(/^[a-z]+:\/\/[^/]+/i, '').split(/[?#]/)[0] || '/'
    const template = normalizePath(bare.replace(/\$\{[^}]*\}/g, ':expression'))
    const parts = template.split('/')
    let best: RouteDefinition | undefined
    let bestScore = -1
    for (const route of this.routes.values()) {
      if (route.method !== normalizedMethod) continue
      const pattern = route.path.split('/')
      if (pattern.length !== parts.length) continue
      const score = scoreMatch(pattern, parts)
      if (score === undefined) continue
      // Same precedence rule as `match()`: a page button must be gated by the
      // contract the request will actually reach. A declared template segment is
      // an opaque value, so the parameterized route is the right contract for it
      // even when another route has a literal segment there.
      if (score > bestScore) {
        best = route
        bestScore = score
      }
    }
    return best?.access
  }

  /** Freeze the registry before listen; later registrations fail. */
  freeze(): void {
    this.assertOpen()
    this.frozen = true
  }

  get isFrozen(): boolean {
    return this.frozen
  }

  get size(): number {
    return this.routes.size
  }

  private validate(definition: RouteDefinition<any, any, any, any>): void {
    if (!definition.id || typeof definition.id !== 'string') throw new Error('API route id is required')
    if (this.routes.has(definition.id)) throw new Error(`Duplicate API route id: ${definition.id}`)
    if (!METHOD_PATTERN.test(definition.method)) throw new Error(`Invalid HTTP method: ${definition.method}`)
    if (!definition.handler || typeof definition.handler !== 'function') {
      throw new Error(`API route ${definition.id} requires a handler`)
    }
    const path = normalizePath(definition.path)
    if (!definition.system && !path.startsWith('/api/')) {
      throw new Error(`Business API route ${definition.id} must start with /api/`)
    }
    assertAccess(definition.access, definition.id)
    const seen = new Set<string>()
    for (const param of paramNames(path)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(param)) throw new Error(`Invalid path parameter: ${param}`)
      if (seen.has(param)) throw new Error(`Duplicate path parameter ${param} on ${definition.id}`)
      seen.add(param)
    }
    if (definition.responseMode && !['result', 'native', 'stream', 'sse'].includes(definition.responseMode)) {
      throw new Error(`Invalid response mode on ${definition.id}`)
    }
    if (definition.audit && (!definition.audit.action || !definition.audit.resource)) {
      throw new Error(`Audit declaration on ${definition.id} requires action and resource`)
    }
  }

  private assertOpen(): void {
    if (this.frozen) throw new Error('API registry is frozen; routes cannot be added after startup')
  }
}

/**
 * Score how specifically `pattern` matches `parts`; `undefined` means no match.
 *
 * One point per segment where both sides agree, and one extra where a literal
 * pattern segment matched a literal request segment. A `:expression` placeholder
 * (a page's `${row.id}`) scores zero against a literal pattern segment but one
 * against a parameterized one, because an opaque runtime value is what a
 * parameter means — that keeps `accessOf('/api/x/${row.id}')` on the `:id`
 * contract instead of a static sibling such as `/api/x/options`.
 */
function scoreMatch(pattern: string[], parts: string[]): number | undefined {
  let score = 0
  for (let index = 0; index < pattern.length; index++) {
    const expected = pattern[index]!
    const actual = parts[index]!
    if (expected === actual) {
      score += actual.startsWith(':') ? 1 : 2
      continue
    }
    const expectedParam = expected.startsWith(':')
    const actualParam = actual.startsWith(':')
    if (!expectedParam && !actualParam) return undefined
    // A parameter pattern segment matches anything; a literal pattern segment
    // may only match a placeholder, and only weakly.
    if (expectedParam) score += 1
    else if (!actualParam) return undefined
  }
  return score
}

/**
 * True when `candidate` is a strictly better match than `current`.
 *
 * The router (Fastify/find-my-way) prefers literal segments over parameters, so
 * the registry must apply the same precedence; otherwise `accessOf()` could gate
 * a button by one contract while the request reaches another. When both paths are
 * equally specific the earlier registration wins, which keeps the result stable.
 */
function moreSpecific(candidate: string, current: string): boolean {
  const left = candidate.split('/')
  const right = current.split('/')
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const leftParam = left[index]!.startsWith(':')
    const rightParam = right[index]!.startsWith(':')
    if (leftParam !== rightParam) return !leftParam
  }
  return false
}

/**
 * Compare one path segment. `:param` on either side matches any non-empty
 * value; a DSL expression was already rewritten to `:expression`. The leading
 * empty segment of an absolute path matches itself.
 */
function segmentMatches(expected: string, actual: string): boolean {
  if (expected === actual) return true
  if (!actual) return false
  if (expected.startsWith(':')) return true
  if (actual.startsWith(':')) return true
  return false
}

/** Match `/api/x/:id` against `/api/x/42`. */
export function matchPath(pattern: string, actual: string): Record<string, string> | undefined {
  const patternParts = normalizePath(pattern).split('/')
  const actualParts = normalizePath(actual).split('/')
  if (patternParts.length !== actualParts.length) return undefined
  const params: Record<string, string> = {}
  for (let index = 0; index < patternParts.length; index++) {
    const expected = patternParts[index]!
    const value = actualParts[index]!
    if (expected.startsWith(':')) {
      if (!value) return undefined
      try {
        params[expected.slice(1)] = decodeURIComponent(value)
      } catch {
        return undefined
      }
    } else if (expected !== value) {
      return undefined
    }
  }
  return params
}

/** Validate an access policy value at runtime (defence in depth). */
export function assertAccess(access: AccessPolicy, routeId = 'route'): void {
  const candidate = access as { type?: string; resource?: string; scope?: string } | undefined
  if (!candidate || !candidate.type) {
    throw new ValidationError(
      [{ field: 'access', code: 'REQUIRED', message: 'access must be declared' }],
      CommonCodes.INVALID_ARGUMENT
    )
  }
  if (candidate.type === 'public' || candidate.type === 'authenticated') return
  if (candidate.type !== 'resource' && candidate.type !== 'service' && candidate.type !== 'internal') {
    throw new Error(`Invalid access type on ${routeId}: ${candidate.type}`)
  }
  if (!candidate.resource || !RESOURCE_PATTERN.test(candidate.resource)) {
    throw new Error(`Invalid resource code on ${routeId}: ${candidate.resource}`)
  }
  if (candidate.type === 'resource' && !SCOPE_TYPES.has(candidate.scope as ScopeType)) {
    throw new Error(`Invalid scope type on ${routeId}: ${candidate.scope}`)
  }
}

/** Re-exported principal type for route declarations. */
export type { Principal }
