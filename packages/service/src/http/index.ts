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
  AuthorizationError,
  normalizeError,
  type AuthorizationContext,
  type Principal,
  type RequestContext
} from '@comlino/base'
import type { ConfigService } from '@comlino/core/config'
import { withLogContext, type LoggingService } from '@comlino/core/logging'
import type { I18nService } from '@comlino/core/i18n'
import type { ReadinessService } from '@comlino/core/runtime'
import { applyFieldPolicy } from '@comlino/core/security'
import { ApiRegistry, type RouteDefinition } from '../api/index.js'
import { createRequestContext, headerValue, parseScopeSelector, resolveRequestId, resolveTraceId } from '../context/index.js'
import {
  AccessGuard,
  AnonymousAuthProvider,
  DefaultDenyAuthorizationPort,
  defaultScopePolicy,
  type AuthProvider,
  type AuthorizationPort,
  type ScopePolicy
} from '../security/index.js'
import { assertSchema } from '../validation/index.js'
import { toHttpError, notFound } from '../exception/index.js'
import {
  NoopAuditPort,
  accessLogEntry,
  captureAuditFields,
  resolveAuditTarget,
  type AuditPort
} from '../observability/index.js'
import { buildOpenApi, renderDocsHtml } from '../openapi/index.js'
import { formatSseEvent, SseChannel } from '../stream/index.js'
import { contentDisposition } from '../transfer/index.js'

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

interface RequestState {
  requestId: string
  traceId: string
  startedAt: number
  route?: RouteDefinition
  context?: RequestContext
  authorization?: AuthorizationContext
}

declare module 'fastify' {
  interface FastifyRequest {
    comlino?: RequestState
  }
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Normalize a static asset mount prefix: leading slash, no trailing slash.
 * A root mount (`/`) is rejected because it would shadow every route.
 */
function normalizeAssetPrefix(prefix: string): string {
  const trimmed = (prefix || '/').trim()
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  const normalized = withLeading.replace(/\/+$/, '')
  if (normalized === '') {
    throw new Error('Asset prefix must not be the site root; use a dedicated prefix such as /modules')
  }
  return normalized
}


/**
 * Path prefixes owned by the server. Connect middleware (dev frontend server)
 * never sees them, so it cannot shadow API, health, docs, asset or socket routes.
 */
const RESERVED_MIDDLEWARE_PREFIXES = ['/api', '/health', '/docs', '/assets', '/modules', '/ws']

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

  constructor(private readonly options: HttpServerOptions) {
    this.staticPrefix = options.static
      ? (options.static.prefix ?? '/').replace(/\/+$/, '') || '/'
      : undefined
    this.assetPrefixes = (options.assets ?? []).map((asset) => normalizeAssetPrefix(asset.prefix))
    this.app = Fastify({
      logger: false,
      bodyLimit: options.bodyLimit ?? 1024 * 1024,
      requestTimeout: options.requestTimeoutMs ?? 30_000,
      trustProxy: options.config.config.server?.trustedProxies ?? false,
      routerOptions: { ignoreTrailingSlash: true }
    })
    this.guard = new AccessGuard(
      options.authProvider ?? new AnonymousAuthProvider(),
      options.authorizationPort ?? new DefaultDenyAuthorizationPort(),
      options.scopePolicy ?? defaultScopePolicy(options.realm)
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
      await this.mountMiddleware(this.options.middleware)
    }
    for (const route of this.options.api.list()) this.registerRoute(route)
    await this.app.ready()
    this.assertDeclaredRoutes()
  }

  /**
   * Mount connect-style middleware (e.g. the Vite dev server) on the same
   * listener. Paths owned by the API are always skipped so a frontend
   * middleware can never shadow declared routes or system endpoints.
   * `@fastify/middie` is imported lazily: production never loads it.
   */
  private async mountMiddleware(
    middleware: ReadonlyArray<(request: unknown, response: unknown, next: (error?: unknown) => void) => void>
  ): Promise<void> {
    let middie: (instance: FastifyInstance, options: Record<string, unknown>) => Promise<void>
    try {
      const mod = (await import('@fastify/middie')) as unknown as { default: typeof middie }
      middie = mod.default
    } catch {
      throw new Error(
        'HTTP middleware was configured but @fastify/middie is not installed; install it as a development dependency'
      )
    }
    await this.app.register(middie, { hook: 'onRequest' })
    const use = (this.app as unknown as { use: (handler: unknown) => void }).use.bind(this.app)
    use((request: unknown, response: unknown, next: (error?: unknown) => void): void => {
      const url = (request as { url?: string }).url ?? ''
      const path = url.split('?')[0] || '/'
      if (RESERVED_MIDDLEWARE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
        next()
        return
      }
      // Compose the configured chain with connect semantics: each handler runs
      // until one calls next(), then the following handler takes over.
      let index = -1
      const dispatch = (error?: unknown): void => {
        if (error) {
          next(error)
          return
        }
        index += 1
        const handler = middleware[index]
        if (!handler) {
          next()
          return
        }
        try {
          handler(request, response, dispatch)
        } catch (thrown) {
          next(thrown)
        }
      }
      dispatch()
    })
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
    this.options.api.registerSystem({
      id: 'system.health.live',
      method: 'GET',
      path: '/health/live',
      access: { type: 'public' },
      responseMode: 'native',
      handler: () => ({ status: 'ok' })
    })
    this.options.api.registerSystem({
      id: 'system.health.ready',
      method: 'GET',
      path: '/health/ready',
      access: { type: 'public' },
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
        responseMode: 'native',
        handler: () => openapi()
      })
      this.options.api.registerSystem({
        id: 'system.docs.html',
        method: 'GET',
        path: basePath,
        access: { type: 'public' },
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
    try {
      principal = (await this.guard.authenticate(authRequest, publicRoute)) ?? ANONYMOUS_PRINCIPAL
    } catch (error) {
      await this.recordAuditFailure(route, state, error, undefined)
      throw error
    }
    const query = (request.query ?? {}) as Record<string, unknown>
    const readOnly = request.method === 'GET' || request.method === 'HEAD'
    const scope = parseScopeSelector({
      // The selected scope normally arrives as cookies; the headers stay for
      // programmatic callers and explicitly override the cookie value.
      cookieHeader: headerValue(request.headers, 'cookie'),
      scopeHeader: headerValue(request.headers, 'x-comlino-scope'),
      tenantHeader: headerValue(request.headers, 'x-comlino-tenant'),
      workspaceHeader: headerValue(request.headers, 'x-comlino-workspace'),
      projectHeader: headerValue(request.headers, 'x-comlino-project'),
      // Query selectors are a read-only convenience; mutations must use cookies.
      query: readOnly ? query : undefined
    })
    const locale = this.options.i18n.resolveLocale({
      requested: [headerValue(request.headers, 'x-comlino-locale')],
      acceptLanguage: headerValue(request.headers, 'accept-language')
    })
    const context = createRequestContext({
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      principal,
      scope,
      locale: locale.locale,
      timezone: headerValue(request.headers, 'x-comlino-timezone') ?? locale.timezone,
      requestId: state.requestId,
      traceId: state.traceId,
      ip: request.ip,
      userAgent: headerValue(request.headers, 'user-agent')
    })
    state.context = context
    let authorization: AuthorizationContext | undefined
    try {
      authorization = await this.guard.guard(route, context)
      state.authorization = authorization
    } catch (error) {
      await this.recordAuditFailure(route, state, error, context)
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
      await this.recordAuditFailure(route, state, error, context)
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
      await this.recordAuditSuccess(route, state, context, authorization, durationMs, { params, body, query })
      this.options.logging.get('http.access').info(
        accessLogEntry({
          method: request.method,
          path: route.path,
          status: this.successStatus(route),
          code: 'OK',
          durationMs,
          requestId: state.requestId,
          principal: context.principal,
          tenantId: 'tenantId' in context.scope ? context.scope.tenantId : undefined
        }),
        'request completed'
      )
      return await this.sendResult(route, request, reply, result, context, authorization)
    } catch (error) {
      await this.recordAuditFailure(route, state, error, context, { params, body, query })
      throw error
    } finally {
      request.raw.off('aborted', onAborted)
    }
  }

  private async sendResult(
    route: RouteDefinition,
    request: FastifyRequest,
    reply: FastifyReply,
    result: unknown,
    context: RequestContext,
    authorization?: AuthorizationContext
  ): Promise<unknown> {
    const mode = route.responseMode ?? 'result'
    if (mode === 'sse') {
      return this.sendSse(reply, result, request)
    }
    if (mode === 'stream') {
      if (result && typeof result === 'object' && 'body' in (result as Record<string, unknown>)) {
        const streamResult = result as {
          body: NodeJS.ReadableStream | AsyncIterable<Uint8Array>
          contentType?: string
          fileName?: string
        }
        if (streamResult.contentType) reply.type(streamResult.contentType)
        if (streamResult.fileName) {
          if (typeof streamResult.fileName !== 'string') throw new Error('Stream fileName must be a string')
          reply.header('content-disposition', contentDisposition(streamResult.fileName))
        }
        // Downloads are authorized per caller and the URL alone is not a
        // capability (`/api/files/:id/content`), so a shared proxy must not keep
        // the body: otherwise the next caller could be served it without any
        // authorization at all.
        if (reply.getHeader('cache-control') === undefined) reply.header('cache-control', 'private, no-store')
        return reply.send(streamResult.body)
      }
      if (result === undefined || result === null) return reply.status(204).send()
      return reply.send(result as never)
    }
    if (mode === 'native') {
      if (result && typeof result === 'object' && 'statusCode' in (result as Record<string, unknown>)) {
        const native = result as {
          statusCode: number
          body: unknown
          /**
           * Response headers. An array value emits the header once per entry,
           * which is required for `set-cookie`: RFC 6265 forbids folding several
           * cookies into one comma-separated value, and a browser would then keep
           * only a single mangled cookie.
           */
          headers?: Record<string, string | string[]>
        }
        if (!Number.isInteger(native.statusCode) || native.statusCode < 100 || native.statusCode > 599) {
          throw new Error(`Invalid native response status: ${String(native.statusCode)}`)
        }
        for (const [name, value] of Object.entries(native.headers ?? {})) reply.header(name, value)
        // Native responses are per-caller too (`/api/sitemap`, `/api/pages/:id`
        // carry the caller's menus, permissions and filtered DSL). Default to
        // `no-store` unless the handler opted into its own caching policy, so a
        // shared proxy never serves one identity's bootstrap to another.
        if (native.headers?.['cache-control'] === undefined) reply.header('cache-control', 'no-store')
        return reply.status(native.statusCode).send(native.body)
      }
      if (result === undefined || result === null) return reply.status(204).send()
      reply.header('cache-control', 'no-store')
      return reply.send(result as never)
    }
    if (result === undefined) return reply.status(204).send()
    reply.header('cache-control', 'no-store')
    // Field policies are enforced in the presentation boundary as well as in
    // repositories/DTOs; SECRET fields are omitted by default.
    const data = authorization
      ? applyFieldPolicy(result, authorization.fields ?? {}, {
          ...(route.exposeSecretFields !== undefined ? { allowSecretFields: route.exposeSecretFields } : {})
        })
      : result
    return reply.status(this.successStatus(route)).send({
      success: true,
      code: 'OK',
      data,
      requestId: context.requestId
    })
  }

  private async sendSse(reply: FastifyReply, result: unknown, request: FastifyRequest): Promise<unknown> {
    if (!(result instanceof SseChannel) && !(result && typeof (result as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function')) {
      throw new Error('SSE route must return an SseChannel or AsyncIterable')
    }
    reply.hijack()
    const channel = result instanceof SseChannel ? result : undefined
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
      'x-request-id': request.comlino?.requestId ?? '',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      ...(this.options.csp ? { 'content-security-policy': this.options.csp } : {})
    })
    const heartbeat = setInterval(() => {
      if (!reply.raw.writableEnded) reply.raw.write(': ping\n\n')
    }, 15_000)
    heartbeat.unref?.()
    const close = () => channel?.close()
    request.raw.on('close', close)
    try {
      for await (const event of result as AsyncIterable<{ id?: string; event?: string; data: unknown; retry?: number }>) {
        if (reply.raw.writableEnded) break
        reply.raw.write(formatSseEvent(event))
      }
    } finally {
      clearInterval(heartbeat)
      request.raw.off('close', close)
      if (!reply.raw.writableEnded) reply.raw.end()
    }
    return reply
  }

  private successStatus(route: RouteDefinition): number {
    return route.successStatus ?? 200
  }

  private isCsrfProtected(request: FastifyRequest): boolean {
    if (!this.options.csrf) return false
    if (!UNSAFE_METHODS.has(request.method.toUpperCase())) return false
    return !!headerValue(request.headers, 'cookie')
  }

  private async recordAuditSuccess(
    route: RouteDefinition,
    state: RequestState,
    context: RequestContext,
    authorization: AuthorizationContext | undefined,
    durationMs: number,
    request: { params?: unknown; body?: unknown; query?: unknown }
  ): Promise<void> {
    if (!route.audit) return
    try {
      await this.audit.record({
        route,
        declaration: route.audit,
        context,
        authorization,
        success: true,
        code: 'OK',
        durationMs,
        targetId: resolveAuditTarget(route.audit, request),
        detail: captureAuditFields(route.audit, request),
        requestId: state.requestId,
        traceId: state.traceId
      })
    } catch (error) {
      // The handler already ran: its writes are committed. Answering 500 here
      // would invite the client to retry a *successful* mutation, so only a
      // `critical` declaration may fail the request; anything else is logged and
      // the caller still learns the truth.
      if (route.audit.critical) throw error
      this.options.logging
        .get('http.audit')
        .error({ error: (error as Error).message, action: route.audit.action }, 'audit write failed')
    }
  }

  private async recordAuditFailure(
    route: RouteDefinition,
    state: RequestState,
    error: unknown,
    context: RequestContext | undefined,
    request: { params?: unknown; body?: unknown; query?: unknown } = {}
  ): Promise<void> {
    if (!route.audit || !route.audit.recordFailure) return
    if (!context) return
    const normalized = normalizeError(error)
    try {
      await this.audit.record({
        route,
        declaration: route.audit,
        context,
        success: false,
        code: normalized.status.code,
        durationMs: Math.round((performance.now() - state.startedAt) * 100) / 100,
        targetId: resolveAuditTarget(route.audit, request),
        detail: captureAuditFields(route.audit, request),
        requestId: state.requestId,
        traceId: state.traceId
      })
    } catch (auditError) {
      if (route.audit.critical) throw auditError
      this.options.logging.get('http.audit').error({ error: (auditError as Error).message }, 'audit write failed')
    }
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
