import { describe, expect, it } from 'vitest'
import { Context } from 'cordis'
import { Readable } from 'node:stream'
import { ConfigService, type ApplicationConfig, type CorsConfig } from '@comlino/core/config'
import { I18nService, defaultMessages } from '@comlino/core/i18n'
import { LoggingService } from '@comlino/core/logging'
import { ReadinessService } from '@comlino/core/runtime'
import { ApiRegistry, HttpServer, type HttpServerOptions } from '@comlino/service'
import { parseScopeSelector } from '@comlino/service/context'

/**
 * Transport-level failure modes that were reported as the wrong thing.
 *
 * Each case here produced a real symptom before the fix:
 *
 * - a malformed scope cookie answered 400 for *every* request, so a browser with
 *   a stale cookie could neither render the shell (`/api/sitemap`) nor clear it
 *   (`/api/auth/logout`) — a self-inflicted lockout;
 * - a malformed JSON body and an oversized body answered 500, telling clients to
 *   retry and operators to hunt a server bug;
 * - a rejected CORS origin answered 500 instead of simply not granting CORS;
 * - a failing audit sink turned a *committed* write into a 500, inviting a retry
 *   of an operation that had already succeeded;
 * - streamed downloads carried no cache directive, so a shared proxy could serve
 *   one caller's file to the next.
 */

/** CORS is required by the schema, so every test config declares it explicitly. */
const NO_CORS: CorsConfig = { enabled: false, origins: [], credentials: false }

function config(overrides: Partial<NonNullable<ApplicationConfig['server']>> = {}): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'transport', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    server: { host: '127.0.0.1', port: 0, cors: NO_CORS, ...overrides },
    logging: { level: 'error', format: 'json' }
  }
  return new ConfigService(value, process.cwd())
}

async function setup(
  options: { server?: Partial<NonNullable<ApplicationConfig['server']>>; serverOptions?: Partial<HttpServerOptions> } = {}
) {
  const ctx = new Context()
  const logging = new LoggingService(ctx, { memory: true, level: 'error' })
  const i18n = new I18nService(ctx, { defaultLocale: 'en-US', supportedLocales: ['en-US'] })
  i18n.addMessages('en-US', defaultMessages['en-US']!, 'framework')
  const readiness = new ReadinessService(ctx)
  readiness.add({ id: 'test', critical: true, check: () => true })
  const api = new ApiRegistry()
  const server = new HttpServer({
    applicationId: 'transport',
    realm: 'portal',
    config: config(options.server),
    api,
    logging,
    i18n,
    readiness,
    listen: false,
    ...options.serverOptions
  })
  return { api, server }
}

describe('malformed scope cookie', () => {
  it('is treated as no selection instead of failing the request', () => {
    // A cookie can be stale, truncated by hand, or written by another deployment.
    for (const value of ['%3Cscript%3E', 'a b', '', '   ']) {
      const scope = parseScopeSelector({ cookieHeader: `comlino_tenant=${value}` })
      expect(scope).toEqual({ type: 'system' })
    }
    // A usable sibling is still honored: only the malformed part is dropped.
    expect(
      parseScopeSelector({ cookieHeader: 'comlino_tenant=bad%20id; comlino_workspace=w1' })
    ).toEqual({ type: 'system' })
    expect(parseScopeSelector({ cookieHeader: 'comlino_tenant=t1' })).toEqual({ type: 'tenant', tenantId: 't1' })
  })

  it('still rejects a malformed header from a programmatic caller', () => {
    // Headers are chosen per request by code that can be told it is wrong.
    expect(() => parseScopeSelector({ tenantHeader: '<script>' })).toThrow(/INVALID_SCOPE/)
    expect(() => parseScopeSelector({ scopeHeader: 'tenant:' })).toThrow(/INVALID_SCOPE/)
  })

  it('keeps the shell and logout reachable with a broken cookie', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.shell',
      method: 'GET',
      path: '/api/sitemap',
      access: { type: 'public' },
      responseMode: 'native',
      handler: () => ({ statusCode: 200, body: { id: 'portal' } })
    })
    api.register({
      id: 'test.logout',
      method: 'POST',
      path: '/api/auth/logout',
      access: { type: 'public' },
      responseMode: 'native',
      handler: () => ({ statusCode: 200, headers: { 'set-cookie': ['comlino_tenant=; Max-Age=0'] }, body: { ok: true } })
    })
    const broken = { cookie: 'comlino_tenant=%3Cscript%3E' }
    // Both must work: without the shell the page cannot render, and without
    // logout the user cannot recover from the bad cookie at all.
    const shell = await server.inject({ method: 'GET', url: '/api/sitemap', headers: broken })
    expect(shell.statusCode).toBe(200)
    const logout = await server.inject({ method: 'POST', url: '/api/auth/logout', headers: broken })
    expect(logout.statusCode).toBe(200)
    expect(logout.headers['set-cookie']).toBeDefined()
    await server.close()
  })
})

describe('transport-level request errors', () => {
  it('reports unparseable and oversized bodies as client errors', async () => {
    const { api, server } = await setup({ serverOptions: { bodyLimit: 64 } })
    api.register({ id: 'test.write', method: 'POST', path: '/api/write', access: { type: 'public' }, handler: () => 'ok' })
    // Registered up front: the first request freezes the registry.
    api.register({
      id: 'test.crash',
      method: 'GET',
      path: '/api/crash',
      access: { type: 'public' },
      handler: () => {
        throw new Error('database password=super-secret')
      }
    })

    const malformed = await server.inject({
      method: 'POST',
      url: '/api/write',
      headers: { 'content-type': 'application/json' },
      payload: '{"a":'
    })
    expect(malformed.statusCode).toBe(400)
    expect(malformed.json().code).toBe('COMMON.MALFORMED_BODY')

    const oversized = await server.inject({
      method: 'POST',
      url: '/api/write',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ a: 'x'.repeat(200) })
    })
    expect(oversized.statusCode).toBe(413)
    expect(oversized.json().code).toBe('COMMON.PAYLOAD_TOO_LARGE')

    // A genuine handler crash still reports a server error, and still hides the
    // internal message.
    const crash = await server.inject({ method: 'GET', url: '/api/crash' })
    expect(crash.statusCode).toBe(500)
    expect(JSON.stringify(crash.json())).not.toContain('super-secret')
    await server.close()
  })
})

describe('CORS origin rejection', () => {
  it('serves the request without CORS headers instead of failing it', async () => {
    const { api, server } = await setup({
      server: { cors: { enabled: true, origins: ['https://good.example'], credentials: true } }
    })
    api.register({ id: 'test.data', method: 'GET', path: '/api/data', access: { type: 'public' }, handler: () => 'ok' })

    const denied = await server.inject({
      method: 'GET',
      url: '/api/data',
      headers: { origin: 'https://evil.example' }
    })
    // The policy is "do not grant CORS", not "crash": the browser blocks the read
    // because the allow header is absent.
    expect(denied.statusCode).toBe(200)
    expect(denied.headers['access-control-allow-origin']).toBeUndefined()

    const allowed = await server.inject({
      method: 'GET',
      url: '/api/data',
      headers: { origin: 'https://good.example' }
    })
    expect(allowed.headers['access-control-allow-origin']).toBe('https://good.example')
    await server.close()
  })
})

describe('audit sink failure after the handler ran', () => {
  it('keeps a committed write successful when the declaration is not critical', async () => {
    let writes = 0
    const { api, server } = await setup({
      serverOptions: {
        audit: {
          async record() {
            throw new Error('audit store unavailable')
          }
        }
      }
    })
    api.register({
      id: 'test.create',
      method: 'POST',
      path: '/api/create',
      access: { type: 'public' },
      audit: { action: 'TEST_CREATE', resource: 'test.thing:create' },
      handler: async () => {
        writes += 1
        return { id: 'created' }
      }
    })
    const response = await server.inject({ method: 'POST', url: '/api/create', payload: {} })
    // The row is committed; answering 500 would make the client retry a write
    // that already happened.
    expect(writes).toBe(1)
    expect(response.statusCode).toBe(200)
    await server.close()
  })

  it('fails the request when the declaration is critical', async () => {
    const { api, server } = await setup({
      serverOptions: {
        audit: {
          async record() {
            throw new Error('audit store unavailable')
          }
        }
      }
    })
    api.register({
      id: 'test.critical',
      method: 'POST',
      path: '/api/critical',
      access: { type: 'public' },
      audit: { action: 'TEST_CRITICAL', resource: 'test.thing:create', critical: true },
      handler: () => ({ id: 'created' })
    })
    const response = await server.inject({ method: 'POST', url: '/api/critical', payload: {} })
    // A security-relevant operation must not be acknowledged without its audit
    // trail; this is the documented fail-closed case.
    expect(response.statusCode).toBe(500)
    await server.close()
  })
})

describe('streamed downloads', () => {
  it('are not cacheable by a shared proxy', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.download',
      method: 'GET',
      path: '/api/download',
      access: { type: 'public' },
      responseMode: 'stream',
      handler: () => ({
        body: Readable.from(['private bytes']),
        contentType: 'text/plain',
        fileName: 'report.txt'
      })
    })
    const response = await server.inject({ method: 'GET', url: '/api/download' })
    expect(response.statusCode).toBe(200)
    // Downloads are authorized per caller; the URL alone is not a capability.
    expect(String(response.headers['cache-control'])).toContain('no-store')
    expect(String(response.headers['content-disposition'])).toContain('report.txt')
    await server.close()
  })
})
