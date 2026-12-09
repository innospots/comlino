import { describe, expect, it } from 'vitest'
import { Context } from 'cordis'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { I18nService, defaultMessages } from '@comlino/core/i18n'
import { LoggingService } from '@comlino/core/logging'
import { ReadinessService } from '@comlino/core/runtime'
import { ApiRegistry, HttpServer } from '@comlino/service'

/**
 * Route precedence: a literal segment must win over a parameter.
 *
 * `/api/iam/roles/options` and `/api/iam/roles/:id` can coexist. Fastify's router
 * prefers the literal, but the registry used to return whichever was registered
 * first. That mattered because page buttons are gated by `accessOf()`: with the
 * parametric route declared first, a page's "options" button would be authorized
 * against `roles/:id` — a different resource — while the request actually reached
 * the options handler. The two must agree, and they must agree on the literal.
 */

const value: ApplicationConfig = {
  schemaVersion: '1.0',
  application: { id: 'route-order', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
  logging: { level: 'error', format: 'json' }
}

async function server(api: ApiRegistry): Promise<HttpServer> {
  const ctx = new Context()
  const logging = new LoggingService(ctx, { memory: true, level: 'error' })
  const i18n = new I18nService(ctx, { defaultLocale: 'en-US', supportedLocales: ['en-US'] })
  i18n.addMessages('en-US', defaultMessages['en-US']!, 'framework')
  const readiness = new ReadinessService(ctx)
  readiness.add({ id: 'test', critical: true, check: () => true })
  return new HttpServer({
    applicationId: 'route-order',
    realm: 'portal',
    config: new ConfigService(value, process.cwd()),
    api,
    logging,
    i18n,
    readiness,
    listen: false
  })
}

/** Declare the parametric route *first*, which is what used to decide the answer. */
function declare(api: ApiRegistry): void {
  api.register({
    id: 'test.read',
    method: 'GET',
    path: '/api/things/:id',
    access: { type: 'public' },
    handler: () => 'by-id'
  })
  api.register({
    id: 'test.options',
    method: 'GET',
    path: '/api/things/options',
    access: { type: 'public' },
    handler: () => 'options'
  })
}

describe('registry route precedence', () => {
  it('resolves the same literal route the router serves', async () => {
    const api = new ApiRegistry()
    declare(api)
    const http = await server(api)

    // The registry must agree with the router, not with registration order.
    expect(api.match('GET', '/api/things/options')?.route.id).toBe('test.options')
    expect(api.match('GET', '/api/things/42')?.route.id).toBe('test.read')
    expect(api.match('GET', '/api/things/42')?.params).toEqual({ id: '42' })

    const literal = await http.inject({ method: 'GET', url: '/api/things/options' })
    expect(literal.json().data).toBe('options')
    const parametric = await http.inject({ method: 'GET', url: '/api/things/42' })
    expect(parametric.json().data).toBe('by-id')
    await http.close()
  })

  it('gates a page button by the contract the request will reach', () => {
    // Two different resources: a page's "options" button must be checked against
    // the options contract, not against `things/:id` merely because that route was
    // registered first.
    const api = new ApiRegistry()
    api.register({
      id: 'test.read',
      method: 'GET',
      path: '/api/things/:id',
      access: { type: 'resource', resource: 'test.thing:read', scope: 'tenant' },
      handler: () => 'by-id'
    })
    api.register({
      id: 'test.options',
      method: 'GET',
      path: '/api/things/options',
      access: { type: 'resource', resource: 'test.thing:list', scope: 'tenant' },
      handler: () => 'options'
    })
    expect(api.accessOf('GET', '/api/things/options')).toMatchObject({ resource: 'test.thing:list' })
    expect(api.accessOf('GET', '/api/things/${row.id}')).toMatchObject({ resource: 'test.thing:read' })
    expect(api.accessOf('GET', '/api/things/42')).toMatchObject({ resource: 'test.thing:read' })
  })

  it('keeps the first declaration when two dynamic routes are equally specific', () => {
    const api = new ApiRegistry()
    api.register({ id: 'test.a', method: 'GET', path: '/api/:one/x', access: { type: 'public' }, handler: () => 'a' })
    api.register({ id: 'test.b', method: 'GET', path: '/api/:two/x', access: { type: 'public' }, handler: () => 'b' })
    // Neither is more specific; the earlier registration wins deterministically.
    expect(api.match('GET', '/api/z/x')?.route.id).toBe('test.a')
  })
})
