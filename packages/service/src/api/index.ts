/**
 * Declared API registry and route contracts.
 *
 * Every business route is declared here before the HTTP adapter starts. The registry
 * validates access policies, normalized paths, duplicate ids/paths and freezes the
 * route set before listen. Business code never registers Fastify routes directly.
 */
import type { AuthorizationContext, Principal, RequestContext, ScopeType } from '@comlino/base'
import { CommonCodes, ValidationError } from '@comlino/base'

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
const SCOPE_TYPES = new Set(['system', 'platform', 'tenant', 'organization', 'workspace', 'project'])
const PATH_PARAM = /:([A-Za-z_][A-Za-z0-9_]*)/g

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
  private readonly ids = new Set<string>()
  private readonly paths = new Map<string, RouteDefinition>()
  private frozen = false

  /** Register a declared route; duplicate id/method+path or invalid access fails. */
  register<Q = unknown, B = unknown, P = unknown, R = unknown>(definition: RouteDefinition<Q, B, P, R>): void {
    this.assertOpen()
    this.validate(definition)
    const key = `${definition.method} ${normalizePath(definition.path)}`
    const existing = this.paths.get(key)
    if (existing) {
      throw new Error(`Duplicate API route ${key} (${existing.id} and ${definition.id})`)
    }
    this.routes.set(definition.id, definition as unknown as RouteDefinition)
    this.ids.add(definition.id)
    this.paths.set(key, definition as unknown as RouteDefinition)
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
    for (const route of this.routes.values()) {
      if (route.method !== normalizedMethod) continue
      const params = matchPath(route.path, normalizedPath)
      if (params) return { route, params }
    }
    return undefined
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
    if (this.ids.has(definition.id)) throw new Error(`Duplicate API route id: ${definition.id}`)
    if (!METHOD_PATTERN.test(definition.method)) throw new Error(`Invalid HTTP method: ${definition.method}`)
    if (!definition.handler || typeof definition.handler !== 'function') {
      throw new Error(`API route ${definition.id} requires a handler`)
    }
    const path = normalizePath(definition.path)
    if (!definition.system && !path.startsWith('/api/')) {
      throw new Error(`Business API route ${definition.id} must start with /api/`)
    }
    if (!definition.access || !definition.access.type) {
      throw new Error(`API route ${definition.id} must declare access`)
    }
    if (definition.access.type === 'resource') {
      if (!RESOURCE_PATTERN.test(definition.access.resource)) {
        throw new Error(`Invalid resource code on ${definition.id}: ${definition.access.resource}`)
      }
      if (!SCOPE_TYPES.has(definition.access.scope)) {
        throw new Error(`Invalid scope type on ${definition.id}: ${definition.access.scope}`)
      }
    }
    if (definition.access.type === 'service' || definition.access.type === 'internal') {
      if (!definition.access.resource) {
        throw new Error(`Service/internal route ${definition.id} requires a resource`)
      }
      if (!RESOURCE_PATTERN.test(definition.access.resource)) {
        throw new Error(`Invalid resource code on ${definition.id}: ${definition.access.resource}`)
      }
    }
    for (const param of paramNames(path)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(param)) throw new Error(`Invalid path parameter: ${param}`)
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
      params[expected.slice(1)] = decodeURIComponent(value)
    } else if (expected !== value) {
      return undefined
    }
  }
  return params
}

/** Validate an access policy value at runtime (defence in depth). */
export function assertAccess(access: AccessPolicy): void {
  if (!access || typeof access !== 'object' || !access.type) {
    throw new ValidationError([{ field: 'access', code: 'REQUIRED', message: 'access must be declared' }], CommonCodes.INVALID_ARGUMENT)
  }
}

/** Re-exported principal type for route declarations. */
export type { Principal }
