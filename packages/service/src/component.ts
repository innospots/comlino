/**
 * Cordis components for the service layer.
 *
 * apiComponent() provides an empty ApiRegistry; domain components register routes
 * through it. httpComponent() mounts Fastify, freezes the registry and starts the
 * listener only after declared dependencies are ready.
 */
import type { Context } from 'cordis'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { ApiRegistry } from './api/index.js'
import { HttpServer, type HttpServerOptions } from './http/index.js'
import type { AuthProvider, AuthorizationPort } from './security/index.js'
import type { AuditPort } from './observability/index.js'
import type { ReadinessService, ConfigService, LoggingService, I18nService } from '@comlino/core'

declare module 'cordis' {
  interface Context {
    api: ApiRegistry
    http: HttpServer
  }
}

/** Options for the API registry component. */
export interface ApiComponentOptions {
  /** Optional hook to register routes during component startup. */
  configure?: (api: ApiRegistry, ctx: Context) => void | Promise<void>
}

/** Provides `ctx.api`; business components register their routes through it. */
export function apiComponent(options: ApiComponentOptions = {}): ComlinoComponentDefinition {
  return {
    id: 'service.api',
    provides: ['api'],
    async apply(ctx) {
      const registry = new ApiRegistry()
      const dispose = ctx.provide('api', registry)
      try {
        if (options.configure) await options.configure(registry, ctx)
      } catch (error) {
        dispose()
        throw error
      }
      return () => dispose()
    }
  }
}

/** Options for the Fastify HTTP component. */
export interface HttpComponentOptions {
  /** Authentication port; resolved from `identity` when omitted. */
  authProvider?: AuthProvider
  /** Authorization port; resolved from `iam` when omitted. */
  authorizationPort?: AuthorizationPort
  /** Optional audit sink; defaults to NoopAuditPort when omitted. */
  audit?: AuditPort
  /** Service name exposing `asAuditPort()`; used when `audit` is omitted. */
  auditService?: string
  docs?: HttpServerOptions['docs']
  multipart?: boolean
  /** Per-file multipart size cap; independent of `bodyLimit` (see HttpServerOptions). */
  multipartFileSize?: number
  static?: HttpServerOptions['static']
  /** Extra read-only asset mounts (packed module assets). */
  assets?: HttpServerOptions['assets']
  /** Development-only connect middleware (e.g. Vite) on the same listener. */
  middleware?: HttpServerOptions['middleware']
  bodyLimit?: number
  requestTimeoutMs?: number
  listen?: boolean
  /** Optional Content-Security-Policy header value. */
  csp?: HttpServerOptions['csp']
  csrf?: HttpServerOptions['csrf']
  /**
   * Service name exposing `verifyCsrf(headers)`, used when `csrf` is omitted and
   * `security.csrf` is enabled in config. Console's identity service implements
   * it; Service never imports Console, so this is a structural port.
   */
  csrfPort?: string
  /** Which scopes a principal may select; defaults to the realm policy. */
  scopePolicy?: HttpServerOptions['scopePolicy']
  /** Additional services that must be ready before the listener starts. */
  after?: ReadonlyArray<string>
  /** Service name providing the authorization port (default: iam). */
  authorizationService?: string
  /** Service name providing the auth provider (default: identity). */
  authService?: string
}

/**
 * Provides `ctx.http` and starts the Fastify listener. The component freezes
 * the API registry and verifies every mounted route is declared before listen.
 */
export function httpComponent(options: HttpComponentOptions = {}): ComlinoComponentDefinition {
  const injected = new Set(['config', 'logging', 'i18n', 'readiness', 'api', ...(options.after ?? [])])
  if (options.auditService) injected.add(options.auditService)
  return {
    id: 'service.http',
    provides: ['http'],
    priority: 1000,
    inject: [...injected],
    async apply(ctx: Context) {
      const config = ctx.get('config') as ConfigService
      const logging = ctx.get('logging') as LoggingService
      const i18n = ctx.get('i18n') as I18nService
      const readiness = ctx.get('readiness') as ReadinessService
      const api = ctx.get('api') as ApiRegistry
      // Packed module assets are known only after the web component resolved its
      // modules, so the web service is the source of truth when `assets` is unset.
      const webAssets =
        options.assets ??
        (ctx.get('web') as { assetMounts?: () => Array<{ prefix: string; root: string }> } | undefined)?.assetMounts?.() ??
        []

      const authorizationPort =
        options.authorizationPort ??
        (ctx.get(options.authorizationService ?? 'iam') as AuthorizationPort | undefined)
      const authProvider =
        options.authProvider ??
        (
          ctx.get(options.authService ?? 'identity') as
            | { authProvider?: AuthProvider }
            | undefined
        )?.authProvider
      let audit = options.audit
      if (!audit && options.auditService) {
        const provider = ctx.get(options.auditService) as { asAuditPort?: () => AuditPort } | undefined
        if (!provider?.asAuditPort) throw new Error(`Audit service ${options.auditService} does not expose asAuditPort()`)
        audit = provider.asAuditPort()
      }
      if (!authorizationPort) throw new Error('Authorization port is not configured')
      // CSRF: an explicit verifier wins; otherwise, when the deployment asks for
      // CSRF protection, resolve it from the configured port. Leaving it undefined
      // would silently disable protection for cookie-authenticated writes.
      let csrf = options.csrf
      if (!csrf && config.config.security?.csrf === true) {
        const reference = options.csrfPort ?? options.authService ?? 'identity'
        const provider = ctx.get(reference) as
          | { verifyCsrf(headers: Record<string, string | string[] | undefined>): boolean | Promise<boolean> }
          | undefined
        if (typeof provider?.verifyCsrf !== 'function') {
          throw new Error(
            `security.csrf is enabled but service "${reference}" does not expose verifyCsrf(); ` +
              'wire a csrf verifier or disable CSRF explicitly'
          )
        }
        csrf = { verify: (request) => provider.verifyCsrf(request.headers as Record<string, string | string[] | undefined>) }
      }
      const server = new HttpServer({
        applicationId: config.config.application.id,
        realm: config.config.application.realm,
        config,
        api,
        logging,
        i18n,
        readiness,
        authProvider,
        authorizationPort,
        audit,
        docs: options.docs,
        multipart: options.multipart,
        multipartFileSize: options.multipartFileSize,
        static: options.static,
        assets: webAssets,
        middleware: options.middleware,
        bodyLimit: options.bodyLimit,
        requestTimeoutMs: options.requestTimeoutMs,
        listen: options.listen,
        csp: options.csp,
        csrf,
        ...(options.scopePolicy !== undefined ? { scopePolicy: options.scopePolicy } : {})
      })
      const dispose = ctx.provide('http', server)
      try {
        await server.prepare()
        if (options.listen !== false) await server.listen()
      } catch (error) {
        dispose()
        await server.close().catch(() => undefined)
        throw error
      }
      const removeCheck = readiness.add({
        id: 'http.listening',
        critical: true,
        check: () => (options.listen === false ? true : server.isListening)
      })
      return async () => {
        removeCheck()
        dispose()
        await server.close()
      }
    }
  }
}
