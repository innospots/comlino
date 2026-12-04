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
      if (options.configure) await options.configure(registry, ctx)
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
  docs?: HttpServerOptions['docs']
  multipart?: boolean
  static?: HttpServerOptions['static']
  bodyLimit?: number
  requestTimeoutMs?: number
  listen?: boolean
  csrf?: HttpServerOptions['csrf']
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
  return {
    id: 'service.http',
    provides: ['http'],
    priority: 1000,
    inject: ['config', 'logging', 'i18n', 'readiness', 'api', ...(options.after ?? [])],
    async apply(ctx: Context) {
      const config = ctx.get('config') as ConfigService
      const logging = ctx.get('logging') as LoggingService
      const i18n = ctx.get('i18n') as I18nService
      const readiness = ctx.get('readiness') as ReadinessService
      const api = ctx.get('api') as ApiRegistry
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
      if (!authorizationPort) throw new Error('Authorization port is not configured')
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
        audit: options.audit,
        docs: options.docs,
        multipart: options.multipart,
        static: options.static,
        bodyLimit: options.bodyLimit,
        requestTimeoutMs: options.requestTimeoutMs,
        listen: options.listen,
        csrf: options.csrf
      })
      const dispose = ctx.provide('http', server)
      try {
        await server.prepare()
        if (options.listen !== false) await server.listen()
      } catch (error) {
        dispose()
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
