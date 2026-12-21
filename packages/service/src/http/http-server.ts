/**
 * Fastify HTTP adapter.
 *
 * Implements the mandatory order: request id/ALS -> CORS -> CSRF -> authentication
 * -> scope -> authorization -> validation -> handler -> field policy/DTO
 * -> audit/access log.
 * Routes are only mounted from ApiRegistry; onRoute rejects undeclared routes.
 */
import { performance } from 'node:perf_hooks'
import { randomUUID } from 'node:crypto'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { resolve } from 'node:path'
import {
  ANONYMOUS_PRINCIPAL,
  AuthenticationError,
  AuthorizationError,
  AuthCodes,
  SESSION_RESTRICTIONS,
  dataScopeFromScope,
  isAuthenticated,
  scopeFromDataScope,
  scopeKey,
  type AuthorizationContext,
  type DataScope,
  type Principal,
  type RequestContext,
  type Scope
} from '@comlino/base'
import type { ConfigService } from '@comlino/core/config'
import { withLogContext, type LoggingService } from '@comlino/core/logging'
import type { I18nService } from '@comlino/core/i18n'
import type { ReadinessService } from '@comlino/core/runtime'
import { ApiRegistry, type RouteDefinition } from '../api/index.js'
import {
  cookiePolicyFromConfig,
  createRequestContext,
  headerValue,
  parseScopeSelector,
  resolveCookieNames,
  resolveRequestId,
  resolveTraceId,
  scopeCookies,
  type CookieNames
} from '../context/index.js'
import {
  AccessGuard,
  AnonymousAuthProvider,
  DefaultDenyAuthorizationPort,
  defaultScopePolicy,
  type AuthProvider,
  type AuthenticatedIdentity,
  type AuthorizationPort,
  type ScopeAccessHandler,
  type ScopePolicy
} from '../security/index.js'
import { assertSchema } from '../validation/index.js'
import { toHttpError, notFound } from '../exception/index.js'
import {
  NoopAuditPort,
  accessLogEntry,
  type AuditPort
} from '../observability/index.js'
import { buildOpenApi, renderDocsHtml } from '../openapi/index.js'
import { sendHttpResult, successStatus } from './response.js'
import type { RequestState } from './request-state.js'
import { recordAuditFailure, recordAuditSuccess } from './request-audit.js'
import { mountMiddleware, normalizeAssetPrefix } from './middleware.js'

/** Fastify adapter configuration and optional ports. */
export interface HttpServerOptions {
  /** Application identity copied into every request context. */
  applicationId: string
  /** Identity realm; Admin/Portal must not share tokens. */
  realm: 'admin' | 'portal' | 'standalone'
  /** Server/CORS/security configuration. */
  config: ConfigService
  /** Frozen declared route registry. */
  api: ApiRegistry
  /** Scoped Pino logger. */
  logging: LoggingService
  /** Message resolver for error envelopes. */
  i18n: I18nService
  /** Readiness/draining state. */
  readiness: ReadinessService
  /** Authentication port; defaults to anonymous if omitted. */
  authProvider?: AuthProvider
  /** Data-scope ownership handler; required by routes declaring dataScope. */
  scopeAccessHandler?: ScopeAccessHandler
  /** Authorization port; defaults to deny if omitted. */
  authorizationPort?: AuthorizationPort
  /** Optional business audit sink. */
  audit?: AuditPort
  /** Build OpenAPI/docs routes. Production can disable them. */
  docs?: { enabled: boolean; path?: string; title?: string; version?: string }
  /** Enable multipart upload parsing. */
  multipart?: boolean
  /**
   * Per-file size cap for multipart uploads.
   *
   * Deliberately separate from `bodyLimit`: that one bounds a JSON body (1 MiB by
   * default) while an upload legitimately carries far more. Tying them together
   * made `@fastify/multipart` stop reading at the JSON limit and hand the handler a
   * *truncated* stream, which the caller then stored as if it were complete.
   *
   * The business layer (file service, settings) remains the authority on the real
   * limit; this is only a transport safety net. Handlers must still check
   * `truncated` on the stream they receive.
   */
  multipartFileSize?: number
  /** Same-port static assets and SPA fallback (production build output). */
  static?: { root: string; prefix?: string; spa?: boolean; index?: string }
  /**
   * Header scope selector policy. `any` preserves current compatible behavior;
   * `service-only` ignores x-comlino-* scope headers for user principals.
   */
  scopeHeaders?: 'any' | 'service-only'
  /**
   * Additional read-only asset roots mounted at their own prefixes, e.g. packed
   * module assets at `/modules/<id>/<version>`. Registered as framework-owned
   * static mounts, never through the API registry.
   */
  assets?: ReadonlyArray<{ prefix: string; root: string }>
  /**
   * Connect-style middleware mounted before routes, on the same Fastify server.
   * Development-only: used to attach the Vite dev server so the frontend and API
   * share one listener. Requires the optional `@fastify/middie` dependency.
   */
  middleware?: ReadonlyArray<(request: unknown, response: unknown, next: (error?: unknown) => void) => void>
  /** Maximum request body size in bytes (default 1 MiB). */
  bodyLimit?: number
  /** Fastify request timeout in milliseconds. */
  requestTimeoutMs?: number
  /** Test hook: do not listen during prepare. */
  listen?: boolean
  /** Optional CSP header value; omit to leave CSP to the deployment edge. */
  csp?: string
  /** Optional double-submit CSRF verifier for cookie-authenticated requests. */
  csrf?: { verify(request: FastifyRequest): boolean | Promise<boolean> }
  /**
   * Which scopes a principal may select. Defaults to {@link defaultScopePolicy}
   * for the configured realm; a deployment may narrow it, never widen it.
   */
  scopePolicy?: ScopePolicy
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Restriction gate. Every route is closed to restricted sessions unless it
 * explicitly opts in; the check runs after authentication and before scope,
 * authorization, schema validation or handler execution.
 */
function assertSessionAccess(route: RouteDefinition, identity: AuthenticatedIdentity | undefined): void {
  const restrictions = identity?.session?.restrictions ?? []
  if (restrictions.length === 0) return
  const allowed = route.allowSessionRestrictions ?? []
  if (restrictions.every((restriction) => allowed.includes(restriction))) return
  throw new AuthorizationError(AuthCodes.PASSWORD_CHANGE_REQUIRED)
}

/**
 * Fastify adapter. Business routes are only mounted from the declared registry;
 * the adapter owns authentication, scope resolution, validation, result
 * envelopes, audit and unified exception mapping.
 */
export class HttpServer {
  readonly app: FastifyInstance
  private readonly guard: AccessGuard
  private readonly audit: AuditPort
  private prepared = false
  private preparing?: Promise<void>
  private listening = false
  private readonly declared = new Set<string>()
  private readonly staticPrefix?: string
  private readonly assetPrefixes: string[]
  private readonly cookieNames: CookieNames

  constructor(private readonly options: HttpServerOptions) {
    this.staticPrefix = options.static
      ? (options.static.prefix ?? '/').replace(/\/+$/, '') || '/'
      : undefined
    this.assetPrefixes = (options.assets ?? []).map((asset) => normalizeAssetPrefix(asset.prefix))
    this.cookieNames = resolveCookieNames(options.config.config.security?.cookie?.names)
    this.app = Fastify({
      logger: false,
      bodyLimit: options.bodyLimit ?? 1024 * 1024,
      requestTimeout: options.requestTimeoutMs ?? 30_000,
      trustProxy: options.config.config.server?.trustedProxies ?? false,
      routerOptions: { ignoreTrailingSlash: true }
    })
    const realmPolicy = defaultScopePolicy(options.realm)
    const customPolicy = options.scopePolicy
    this.guard = new AccessGuard(
      options.authProvider ?? new AnonymousAuthProvider(),
      options.authorizationPort ?? new DefaultDenyAuthorizationPort(),
      customPolicy
        ? { allows: (principal, scope) => realmPolicy.allows(principal, scope) && customPolicy.allows(principal, scope) }
        : realmPolicy
    )
    this.audit = options.audit ?? new NoopAuditPort()
    this.configureHooks()
  }

  /** Prepare routes, CORS, docs and Fastify readiness. Idempotent. */
  async prepare(): Promise<void> {
    if (this.prepared) return
    this.preparing ??= this.prepareInternal()
    await this.preparing
    this.prepared = true
  }

  private async prepareInternal(): Promise<void> {
    this.registerSystemRoutes()
    this.options.api.freeze()
    const corsConfig = this.options.config.config.server?.cors
    if (corsConfig?.enabled) {
      if (corsConfig.credentials && corsConfig.origins.includes('*')) {
        throw new Error('CORS credentials cannot be combined with wildcard origins')
      }
      await this.app.register(cors, {
        origin(origin, callback) {
          // A rejected origin must not become a 500: the policy is "do not grant
          // CORS", so the response is served without `access-control-allow-origin`
          // and the browser blocks the read. Throwing here would turn every
          // request from an unknown origin into a server error.
          callback(null, !origin || corsConfig.origins.includes('*') || corsConfig.origins.includes(origin))
        },
        credentials: corsConfig.credentials,
        methods: corsConfig.methods,
        allowedHeaders: corsConfig.allowedHeaders,
        exposedHeaders: corsConfig.exposedHeaders,
        maxAge: corsConfig.maxAge
      })
    }
    if (this.options.multipart) {
      await this.app.register(multipart, {
        limits: { fileSize: this.options.multipartFileSize ?? 512 * 1024 * 1024, files: 10 }
      })
    }
    if (this.options.static) {
      await this.app.register(fastifyStatic, {
        root: resolve(this.options.static.root),
        prefix: this.options.static.prefix ?? '/',
        // A wildcard mount also matches `/`. With `index: false`, @fastify/send
        // tries to redirect a directory request and fails with 403 instead of
        // letting the SPA fallback serve the shell.
        index: this.options.static.spa ? (this.options.static.index ?? 'index.html') : false,
        wildcard: true,
        dotfiles: 'deny'
      })
    }
    for (const [index, asset] of (this.options.assets ?? []).entries()) {
      // Only the first registration may decorate the reply; further mounts must
      // not redeclare sendFile.
      await this.app.register(fastifyStatic, {
        root: resolve(asset.root),
        prefix: normalizeAssetPrefix(asset.prefix),
        index: false,
        wildcard: true,
        dotfiles: 'deny',
        ...(index === 0 && !this.options.static ? {} : { decorateReply: false })
      })
    }
    if (this.options.middleware && this.options.middleware.length > 0) {
      await mountMiddleware(this.app, this.options.middleware)
    }
    for (const route of this.options.api.list()) this.registerRoute(route)
    await this.app.ready()
    this.assertDeclaredRoutes()
  }

  /** Start listening; readiness becomes true only after this resolves. */
  async listen(): Promise<void> {
    await this.prepare()
    const server = this.options.config.config.server
    if (!server) throw new Error('Server configuration is required to listen')
    await this.app.listen({ host: server.host, port: server.port })
    this.listening = true
  }

  get isListening(): boolean {
    return this.listening
  }

  get instance(): FastifyInstance {
    return this.app
  }

  /**
   * Underlying Node HTTP server, available after `prepare()`. Development
   * tooling (Vite HMR websocket) attaches its upgrade listener here so the
   * frontend and API share one listener.
   */
  get httpServer(): FastifyInstance['server'] {
    return this.app.server
  }

  /** Test helper using Fastify's inject. */
  async inject(input: any): Promise<any> {
    await this.prepare()
    return this.app.inject(input)
  }

  /** Stop listening and release Fastify resources. */
  async close(): Promise<void> {
    if (!this.prepared && !this.preparing) return
    this.listening = false
    this.prepared = false
    await this.app.close()
  }

  private configureHooks(): void {
    this.app.addHook('onRequest', async (request) => {
      request.comlino = {
        requestId: resolveRequestId(headerValue(request.headers, 'x-request-id')),
        traceId: resolveTraceId(headerValue(request.headers, 'x-request-trace-id') ?? headerValue(request.headers, 'traceparent')),
        startedAt: performance.now()
      }
    })
    this.app.addHook('onSend', async (request, reply, payload) => {
      reply.header('x-request-id', request.comlino?.requestId ?? '')
      reply.header('x-content-type-options', 'nosniff')
      reply.header('x-frame-options', 'DENY')
      reply.header('referrer-policy', 'no-referrer')
      if (this.options.csp) reply.header('content-security-policy', this.options.csp)
      return payload
    })
    this.app.addHook('onRoute', (route) => {
      const methods = Array.isArray(route.method) ? route.method : [route.method]
      for (const method of methods) this.assertDeclared(method, route.url)
    })
    this.app.setNotFoundHandler((request, reply) => {
      const state = request.comlino
      const requestId = state?.requestId ?? randomUUID()
      const locale = state?.context?.locale
      const result = notFound(requestId, this.options.i18n, locale)
      const requestPath = request.url.split('?')[0] ?? request.url
      const isApi = requestPath === '/api' || requestPath.startsWith('/api/')
      if (!isApi && this.options.static?.spa && (request.method === 'GET' || request.method === 'HEAD')) {
        const acceptsHtml = String(headerValue(request.headers, 'accept') ?? '').includes('text/html')
        const excluded = ['/api', '/health', '/docs', '/assets', '/ws', ...this.assetPrefixes]
        if (acceptsHtml && !excluded.some((prefix) => request.url.startsWith(prefix))) {
          try {
            return reply.sendFile(this.options.static.index ?? 'index.html')
          } catch {
            /* fall through */
          }
        }
      }
      if (!isApi) {
        reply.status(404).type('text/plain').send('Not Found')
        return
      }
      reply.status(result.status).send(result.body)
    })
    this.app.setErrorHandler((error, request, reply) => {
      const state = request.comlino
      const requestId = state?.requestId ?? randomUUID()
      const locale = state?.context?.locale
      const mapped = toHttpError(error, requestId, this.options.i18n, locale)
      const durationMs = state ? Math.round((performance.now() - state.startedAt) * 100) / 100 : undefined
      this.options.logging.get('http.error').error(
        {
          ...mapped.log,
          requestId,
          route: state?.route?.path,
          method: request.method,
          durationMs,
          stack: mapped.log.expected ? undefined : (error as Error)?.stack
        },
        'request failed'
      )
      if (reply.raw.headersSent) {
        reply.raw.destroy()
        return
      }
      reply.status(mapped.status).send(mapped.body)
    })
  }

  private registerRoute(route: RouteDefinition): void {
    this.declared.add(`${route.method.toUpperCase()} ${route.path}`)
    this.app.route({
      method: route.method,
      url: route.path,
      bodyLimit: route.bodyLimit ?? this.options.bodyLimit ?? 1024 * 1024,
      handler: async (request, reply) => this.handle(route, request, reply)
    })
  }

  private registerSystemRoutes(): void {
    // Public client bootstrap config. Cookie names are not secrets (they appear in
    // Set-Cookie anyway); browsers fetch this before the first request so custom
    // `security.cookie.names` are honored by the CSRF/scope helpers.
    this.options.api.registerSystem({
      id: 'system.runtime.config',
      method: 'GET',
      path: '/api/runtime-config',
      access: { type: 'public' },
      allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
      responseMode: 'native',
      handler: () => ({ cookieNames: this.cookieNames })
    })
    this.options.api.registerSystem({
      id: 'system.health.live',
      method: 'GET',
      path: '/health/live',
      access: { type: 'public' },
      allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
      responseMode: 'native',
      handler: () => ({ status: 'ok' })
    })
    this.options.api.registerSystem({
      id: 'system.health.ready',
      method: 'GET',
      path: '/health/ready',
      access: { type: 'public' },
      allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
      responseMode: 'native',
      handler: async () => {
        const report = await this.options.readiness.report()
        return { statusCode: report.ready ? 200 : 503, body: report }
      }
    })
    if (this.options.docs?.enabled) {
      const basePath = this.options.docs.path ?? '/docs'
      const openapi = () =>
        buildOpenApi(this.options.api.list(), {
          title: this.options.docs?.title ?? 'Comlino API',
          version: this.options.docs?.version ?? '0.1.0'
        })
      this.options.api.registerSystem({
        id: 'system.docs.openapi',
        method: 'GET',
        path: `${basePath}/openapi.json`,
        access: { type: 'public' },
        allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
        responseMode: 'native',
        handler: () => openapi()
      })
      this.options.api.registerSystem({
        id: 'system.docs.html',
        method: 'GET',
        path: basePath,
        access: { type: 'public' },
        allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
        responseMode: 'native',
        handler: () => ({
          statusCode: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
          body: renderDocsHtml(`${basePath}/openapi.json`, this.options.docs?.title ?? 'Comlino API')
        })
      })
    }
  }

  private async handle(route: RouteDefinition, request: FastifyRequest, reply: FastifyReply): Promise<unknown> {
    const state = request.comlino!
    state.route = route
    const headers = request.headers
    if (this.isCsrfProtected(request)) {
      const allowed = await this.options.csrf!.verify(request)
      if (!allowed) throw new AuthorizationError()
    }
    const authRequest = {
      headers: headers as Record<string, string | string[] | undefined>,
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      requestId: state.requestId,
      traceId: state.traceId,
      ip: request.ip,
      userAgent: headerValue(request.headers, 'user-agent')
    }
    const publicRoute = route.access.type === 'public'
    let principal: Principal = ANONYMOUS_PRINCIPAL
    let identity: AuthenticatedIdentity | undefined
    try {
      identity = await this.guard.authenticateIdentity(authRequest, publicRoute)
      principal = identity?.principal ?? ANONYMOUS_PRINCIPAL
      // A restricted session may only reach routes that explicitly opt in. This
      // runs before scope persistence, authorization, validation and the handler
      // so a rejected request has no side effects.
      assertSessionAccess(route, identity)
    } catch (error) {
      await recordAuditFailure(this.audit, this.options.logging, route, state, error, undefined)
      throw error
    }
    const query = (request.query ?? {}) as Record<string, unknown>
    const allowHeaderScope =
      this.options.scopeHeaders !== 'service-only' ||
      principal.kind === 'service' ||
      principal.kind === 'system'
    const parsedScope = parseScopeSelector({
      // Session-backed requests resolve dataScope from the session row later;
      // selector parsing covers token/legacy flows. Cookies remain a mirror and
      // URL query parameters are never consulted.
      cookieHeader: headerValue(request.headers, 'cookie'),
      cookieNames: this.cookieNames,
      ...(allowHeaderScope
        ? {
            scopeHeader: headerValue(request.headers, 'x-comlino-scope'),
            tenantHeader: headerValue(request.headers, 'x-comlino-tenant'),
            workspaceHeader: headerValue(request.headers, 'x-comlino-workspace'),
            projectHeader: headerValue(request.headers, 'x-comlino-project')
          }
        : {}),
      emptyScope: this.options.realm === 'portal' ? 'none' : 'system'
    })
    // Session-backed requests use the server-side session scope; cookie scope
    // values are only a mirror. Legacy sessions (version < 0) and token callers
    // fall back to the selector resolution above. Non-Portal realms do not use a
    // tenant data scope: an empty session data scope keeps their realm default
    // (`system`) instead of turning into `none`.
    let scope = parsedScope
    let dataScope: DataScope = dataScopeFromScope(parsedScope, 0)
    const bearerToken = headerValue(request.headers, 'authorization') !== undefined
    let sessionScope: Scope | undefined
    if (!bearerToken && identity?.session && identity.session.dataScope.version >= 0) {
      // Browser session: the server-side session row is authoritative; cookie
      // scope values are only a mirror.
      sessionScope =
        identity.session.dataScope.level === 'none' && this.options.realm !== 'portal'
          ? { type: 'system' }
          : scopeFromDataScope(identity.session.dataScope)
      scope = sessionScope
      dataScope = dataScopeFromScope(sessionScope, identity.session.dataScope.version)
    } else if (identity?.session) {
      dataScope = dataScopeFromScope(parsedScope, 0)
    }
    const locale = this.options.i18n.resolveLocale({
      requested: [headerValue(request.headers, 'x-comlino-locale')],
      acceptLanguage: headerValue(request.headers, 'accept-language')
    })
    let context = createRequestContext({
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      principal,
      scope,
      dataScope,
      locale: locale.locale,
      timezone: headerValue(request.headers, 'x-comlino-timezone') ?? locale.timezone,
      requestId: state.requestId,
      traceId: state.traceId,
      ...(identity?.session?.restrictions !== undefined && identity.session.restrictions.length > 0
        ? { sessionRestrictions: identity.session.restrictions }
        : {}),
      ip: request.ip,
      userAgent: headerValue(request.headers, 'user-agent')
    })
    state.context = context
    let authorization: AuthorizationContext | undefined
    try {
      if (route.dataScope && route.dataScope.require !== 'none') {
        // Authentication precedes scope verification so anonymous callers get 401,
        // not a misleading 403 from the ownership handler.
        if (route.access.type !== 'public' && !isAuthenticated(principal)) throw new AuthenticationError()
        if (!this.options.scopeAccessHandler) {
          throw new AuthorizationError(undefined, { reason: 'scope access handler is not configured' })
        }
        const verified = await this.options.scopeAccessHandler.verify({
          principal,
          requested: {
            ...(dataScope.tenantId !== undefined ? { tenantId: dataScope.tenantId } : {}),
            ...(dataScope.workspaceId !== undefined ? { workspaceId: dataScope.workspaceId } : {}),
            ...(dataScope.projectId !== undefined ? { projectId: dataScope.projectId } : {})
          },
          required: route.dataScope.require,
          ...(route.dataScope.workspaceMembership !== undefined
            ? { workspaceMembership: route.dataScope.workspaceMembership }
            : {}),
          ...(route.dataScope.projectMembership !== undefined
            ? { projectMembership: route.dataScope.projectMembership }
            : {}),
          version: dataScope.version
        })
        let committedVersion = verified.version
        // Legacy sessions created before scope storage fall back to the cookie once;
        // persist the verified selection so later requests use the session directly.
        if (identity?.session && identity.session.dataScope.version < 0) {
          try {
            const committed = await this.guard.commitScope(identity.session.id, verified)
            if (committed.version !== undefined) committedVersion = committed.version
          } catch {
            // Migration write is best-effort; the request itself was already verified.
          }
        }
        dataScope = committedVersion === verified.version ? verified : { ...verified, version: committedVersion }
        scope = scopeFromDataScope(verified)
        context = { ...context, scope, dataScope }
        state.context = context
      }
      authorization = await this.guard.guard(route, context)
      if (authorization) {
        context = { ...context, scope: authorization.scope }
        state.context = context
      }
      state.authorization = authorization
      reply.header('x-comlino-scope-version', String(context.dataScope?.version ?? 0))
      if (sessionScope !== undefined && scopeKey(sessionScope) !== scopeKey(parsedScope)) {
        this.options.logging.get('http.scope').warn(
          {
            requestId: state.requestId,
            userId: principal.id,
            resolved: scopeKey(sessionScope),
            cookie: scopeKey(parsedScope)
          },
          'SCOPE_STALE cookie resynced from session'
        )
        const cookie = cookiePolicyFromConfig(this.options.config.config.security?.cookie)
        reply.header(
          'set-cookie',
          scopeCookies(sessionScope, cookie)
        )
      }
    } catch (error) {
      await recordAuditFailure(this.audit, this.options.logging, route, state, error, context)
      throw error
    }

    let params: unknown
    let body: unknown
    let querystring: unknown
    let validatedHeaders: unknown = request.headers
    try {
      params = assertSchema(route.schema?.params, request.params ?? {}, 'params')
      querystring = assertSchema(route.schema?.querystring, query, 'query')
      body = assertSchema(route.schema?.body, request.body ?? {}, 'body')
      if (route.schema?.headers) validatedHeaders = assertSchema(route.schema.headers, request.headers, 'headers')
    } catch (error) {
      await recordAuditFailure(this.audit, this.options.logging, route, state, error, context)
      throw error
    }

    const controller = new AbortController()
    const onAborted = () => controller.abort(new Error('Request aborted'))
    request.raw.on('aborted', onAborted)
    request.raw.on('close', () => {
      if (!request.raw.complete) controller.abort(new Error('Request aborted'))
    })
    const handlerRequest = {
      context,
      authorization,
      ...(identity?.session !== undefined ? { session: identity.session } : {}),
      query: querystring,
      body,
      params,
      headers: validatedHeaders as Record<string, string | string[] | undefined>,
      signal: controller.signal,
      requestId: state.requestId,
      raw: request
    }
    const started = performance.now()
    try {
      const result = await withLogContext(
        {
          requestId: state.requestId,
          traceId: state.traceId,
          userId: context.principal.kind === 'anonymous' ? undefined : context.principal.id,
          tenantId: 'tenantId' in context.scope ? context.scope.tenantId : undefined,
          workspaceId: 'workspaceId' in context.scope ? context.scope.workspaceId : undefined,
          projectId: 'projectId' in context.scope ? context.scope.projectId : undefined,
          applicationId: context.applicationId,
          realm: context.realm,
          locale: context.locale
        },
        () => route.handler(handlerRequest)
      )
      const durationMs = Math.round((performance.now() - started) * 100) / 100
      await recordAuditSuccess(this.audit, this.options.logging, route, state, context, authorization, durationMs, { params, body, query })
      this.options.logging.get('http.access').info(
        accessLogEntry({
          method: request.method,
          path: route.path,
          status: successStatus(route),
          code: 'OK',
          durationMs,
          requestId: state.requestId,
          principal: context.principal,
          tenantId: 'tenantId' in context.scope ? context.scope.tenantId : undefined
        }),
        'request completed'
      )
      return await sendHttpResult(route, request, reply, result, context, authorization, this.options.csp)
    } catch (error) {
      await recordAuditFailure(this.audit, this.options.logging, route, state, error, context, { params, body, query })
      throw error
    } finally {
      request.raw.off('aborted', onAborted)
    }
  }

  private isCsrfProtected(request: FastifyRequest): boolean {
    if (!this.options.csrf) return false
    if (!UNSAFE_METHODS.has(request.method.toUpperCase())) return false
    return !!headerValue(request.headers, 'cookie')
  }

  private assertDeclared(method: string, url: string): void {
    const normalized = url.endsWith('/') && url.length > 1 ? url.slice(0, -1) : url
    // Fastify static registers framework-owned wildcard routes. Respect the
    // configured prefixes instead of assuming `/assets`.
    if (this.options.static && this.staticPrefix) {
      const prefix = this.staticPrefix
      if (url === `${prefix === '/' ? '' : prefix}/*` || (prefix !== '/' && normalized.startsWith(`${prefix}/`))) return
    }
    for (const prefix of this.assetPrefixes) {
      if (normalized === `${prefix}/*` || normalized === prefix || normalized.startsWith(`${prefix}/`)) return
    }
    const methods = method === 'HEAD' ? ['HEAD', 'GET'] : [method]
    const declared = methods.some((entry) => {
      const key = `${entry.toUpperCase()} ${normalized}`
      if (this.declared.has(key)) return true
      // CORS preflight and Fastify automatic OPTIONS/HEAD routes.
      if (entry === 'OPTIONS') return true
      return false
    })
    if (!declared) {
      throw new Error(`Route was registered outside the declared API registry: ${method} ${url}`)
    }
  }

  private assertDeclaredRoutes(): void {
    // Fastify may add an automatic HEAD for GET routes; those are covered by
    // the onRoute assertion. The registry itself is frozen and complete.
    if (this.options.api.list().length !== this.declared.size) {
      const declared = this.options.api.list().map((route) => `${route.method} ${route.path}`)
      const missing = declared.filter((key) => !this.declared.has(key))
      if (missing.length > 0) throw new Error(`Declared routes not mounted: ${missing.join(', ')}`)
    }
  }
}
