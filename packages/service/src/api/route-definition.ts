import type {
  AuthorizationContext,
  DataScope,
  DataScopeRequirement,
  RequestContext,
  ScopeType,
  SessionRestriction
} from '@comlino/base'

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
  /** Present when the request authenticated with a server-side session. */
  session?: { id: string; dataScope: DataScope }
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

/** Data-scope declaration for a route; assessed before resource authorization. */
export type DataScopeDeclaration =
  | {
      require: DataScopeRequirement
      /** Also require workspace/project ownership checks when present. */
      workspaceMembership?: boolean
      projectMembership?: boolean
    }
  | {
      require: 'none'
      /** Global-only route: reason is required for review. */
      reason: string
    }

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
  /** Optional data-scope ownership requirement, verified before resource authorization. */
  dataScope?: DataScopeDeclaration
  /**
   * Session restrictions this route explicitly accepts.
   *
   * Default is empty: any authenticated identity carrying a restriction is
   * rejected with `AUTH.PASSWORD_CHANGE_REQUIRED` before scope/authorization.
   * Only the routes needed to recover (state, password change, logout, login,
   * runtime shell and the password-change page) may opt in.
   */
  allowSessionRestrictions?: ReadonlyArray<SessionRestriction>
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
