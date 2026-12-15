import { Context } from 'cordis'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import {
  ANONYMOUS_PRINCIPAL,
  AuthCodes,
  AuthorizationError,
  AUTHORIZATION_CONTEXT_BRAND,
  type AuthorizationContext,
  type Principal
} from '@comlino/base'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { I18nService } from '@comlino/core/i18n'
import { defaultMessages } from '@comlino/core/i18n'
import { LoggingService } from '@comlino/core/logging'
import { ReadinessService } from '@comlino/core/runtime'
import { ApiRegistry, HttpServer, ScopeAccessHandler, issueAuthorizationContext, matchPath, parseScopeSelector, resolveRequestId } from '@comlino/service'
import type { AuthProvider, AuthorizationPort, HttpServerOptions } from '@comlino/service'

function config(server?: ApplicationConfig['server']): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'test-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    ...(server ? { server } : {}),
    logging: { level: 'error', format: 'json' }
  }
  return new ConfigService(value, process.cwd())
}

const authProvider: AuthProvider = {
  async authenticate(request) {
    const header = request.headers.authorization
    const value = Array.isArray(header) ? header[0] : header
    if (value === 'Bearer user-1') return { id: 'user-1', kind: 'user' }
    if (value === 'Bearer service-1') return { id: 'service-1', kind: 'service', purpose: 'test' }
    return undefined
  }
}

const authorizationPort: AuthorizationPort = {
  async authorize({ context, resource, requiredScope }) {
    if (context.principal.id === 'forbidden') throw new AuthorizationError()
    return issueAuthorizationContext({
      context,
      resource,
      policyVersion: '1',
      rowPredicate: { field: 'tenantId', op: 'eq', values: ['tenantId' in context.scope ? context.scope.tenantId : 'none'] }
    })
  }
}

async function setup(
  staticOptions?: { root: string; spa?: boolean; index?: string },
  serverOverrides: Partial<HttpServerOptions> = {}
) {
  const ctx = new Context()
  const logging = new LoggingService(ctx, { memory: true, level: 'error' })
  const i18n = new I18nService(ctx, { defaultLocale: 'en-US', supportedLocales: ['en-US', 'zh-CN'] })
  i18n.addMessages('en-US', defaultMessages['en-US']!, 'framework')
  i18n.addMessages('zh-CN', defaultMessages['zh-CN']!, 'framework')
  const readiness = new ReadinessService(ctx)
  readiness.add({ id: 'test', critical: true, check: () => true })
  const api = new ApiRegistry()
  const auditEvents: string[] = []
  const auditRecords: Array<{ detail?: unknown; targetId?: string }> = []
  const server = new HttpServer({
    applicationId: 'test-app',
    realm: 'portal',
    config: config(),
    api,
    logging,
    i18n,
    readiness,
    authProvider,
    authorizationPort,
    listen: false,
    static: staticOptions,
    audit: {
      async record(input) {
        auditEvents.push(`${input.success ? 'ok' : 'fail'}:${input.declaration.action}`)
        auditRecords.push({ detail: input.detail, targetId: input.targetId })
      }
    },
    ...serverOverrides
  })
  return { api, server, auditEvents, auditRecords }
}

describe('request context', () => {
  it('parses compact and JSON scope selectors', () => {
    expect(parseScopeSelector({ scopeHeader: 'tenant:t1' })).toEqual({ type: 'tenant', tenantId: 't1' })
    expect(parseScopeSelector({ scopeHeader: '{"type":"project","tenantId":"t","workspaceId":"w","projectId":"p"}' })).toEqual({
      type: 'project',
      tenantId: 't',
      workspaceId: 'w',
      projectId: 'p'
    })
    expect(parseScopeSelector({ tenantHeader: 't1', workspaceHeader: 'w1' })).toEqual({
      type: 'workspace',
      tenantId: 't1',
      workspaceId: 'w1'
    })
    expect(() => parseScopeSelector({ scopeHeader: 'tenant:t1:extra' })).toThrow(/Invalid tenant/)
  })

  it('never trusts malformed request ids', () => {
    expect(resolveRequestId('short')).toMatch(/[0-9a-f-]{10,}/)
    expect(resolveRequestId('valid-request-id-123')).toBe('valid-request-id-123')
  })
})

describe('api registry', () => {
  it('requires declared access, api paths and freezes', async () => {
    const { api, server } = await setup()
    expect(() =>
      api.register({
        id: 'bad.path',
        method: 'GET',
        path: '/customers',
        access: { type: 'public' },
        handler: () => 'x'
      })
    ).toThrow(/\/api/)
    api.register({
      id: 'test.public',
      method: 'GET',
      path: '/api/test/public',
      access: { type: 'public' },
      handler: () => 'ok'
    })
    await server.prepare()
    expect(() =>
      api.register({
        id: 'late',
        method: 'GET',
        path: '/api/late',
        access: { type: 'public' },
        handler: () => 'late'
      })
    ).toThrow(/frozen/)
    await server.close()
  })

  it('rejects duplicate method/path and duplicate ids', async () => {
    const { api, server } = await setup()
    api.register({ id: 'a', method: 'GET', path: '/api/x', access: { type: 'public' }, handler: () => 1 })
    expect(() => api.register({ id: 'b', method: 'GET', path: '/api/x', access: { type: 'public' }, handler: () => 2 })).toThrow(
      /Duplicate API route/
    )
    expect(() => api.register({ id: 'a', method: 'POST', path: '/api/y', access: { type: 'public' }, handler: () => 3 })).toThrow(
      /Duplicate API route id/
    )
    await server.close()
  })

  it('rejects malformed path encoding and duplicate path params', async () => {
    expect(matchPath('/api/:id', '/api/%E0%A4%A')).toBeUndefined()
    const { api, server } = await setup()
    expect(() =>
      api.register({
        id: 'bad.params',
        method: 'GET',
        path: '/api/:id/:id',
        access: { type: 'public' },
        handler: () => undefined
      })
    ).toThrow(/Duplicate path parameter/)
    await server.close()
  })

  it('validates service/internal resource codes', async () => {
    const { api, server } = await setup()
    expect(() =>
      api.register({
        id: 'bad.service',
        method: 'POST',
        path: '/api/internal/sync',
        access: { type: 'service', resource: 'Not A Resource' },
        handler: () => undefined
      })
    ).toThrow(/Invalid resource code/)
    await server.close()
  })
})

describe('http adapter', () => {
  it('serves public routes with a Result envelope and request id', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.public',
      method: 'GET',
      path: '/api/test/public',
      access: { type: 'public' },
      handler: ({ context }) => ({ principal: context.principal.kind })
    })
    const response = await server.inject({ method: 'GET', url: '/api/test/public' })
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.success).toBe(true)
    expect(body.code).toBe('OK')
    expect(body.requestId).toBeTruthy()
    expect(body.data.principal).toBe('anonymous')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    await server.close()
  })

  it('verifies declared data scope before resource authorization', async () => {
    const scopeAccessHandler = new ScopeAccessHandler({
      findTenant: async (tenantId) => (tenantId === 't1' ? { status: 'ACTIVE' } : undefined),
      findMembership: async (userId, tenantId) =>
        userId === 'user-1' && tenantId === 't1' ? { id: 'm1', status: 'ACTIVE' } : undefined
    })
    const { api, server } = await setup(undefined, { scopeAccessHandler })
    api.register({
      id: 'test.scoped.data',
      method: 'GET',
      path: '/api/test/scoped-data',
      access: { type: 'authenticated' },
      dataScope: { require: 'tenant' },
      handler: ({ context }) => ({ scope: context.scope, dataScope: context.dataScope })
    })
    const missing = await server.inject({
      method: 'GET',
      url: '/api/test/scoped-data',
      headers: { authorization: 'Bearer user-1' }
    })
    expect(missing.statusCode).toBe(403)

    const foreign = await server.inject({
      method: 'GET',
      url: '/api/test/scoped-data',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't2' }
    })
    expect(foreign.statusCode).toBe(404)

    const ok = await server.inject({
      method: 'GET',
      url: '/api/test/scoped-data',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
    })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().data).toMatchObject({
      scope: { type: 'tenant', tenantId: 't1' },
      dataScope: { level: 'tenant', tenantId: 't1' }
    })
    await server.close()
  })

  it('can restrict scope headers to service identities', async () => {
    const { api, server } = await setup(undefined, { scopeHeaders: 'service-only' })
    api.register({
      id: 'test.header.policy',
      method: 'GET',
      path: '/api/test/header-policy',
      access: { type: 'authenticated' },
      handler: ({ context }) => context.scope
    })
    const user = await server.inject({
      method: 'GET',
      url: '/api/test/header-policy',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
    })
    expect(user.statusCode).toBe(200)
    expect(user.json().data).toEqual({ type: 'none' })
    const service = await server.inject({
      method: 'GET',
      url: '/api/test/header-policy',
      headers: { authorization: 'Bearer service-1', 'x-comlino-tenant': 't1' }
    })
    expect(service.statusCode).toBe(200)
    expect(service.json().data).toEqual({ type: 'tenant', tenantId: 't1' })
    await server.close()
  })

  it('persists a verified scope for a legacy session after cookie fallback', async () => {
    const commits: Array<{ id: string; tenantId?: string }> = []
    const scopeAccessHandler = new ScopeAccessHandler({
      findTenant: async () => ({ status: 'ACTIVE' }),
      findMembership: async () => ({ id: 'm1', status: 'ACTIVE' })
    })
    const { api, server } = await setup(undefined, {
      authProvider: {
        async authenticate() {
          return { id: 'user-1', kind: 'user' }
        },
        async authenticateIdentity() {
          return {
            principal: { id: 'user-1', kind: 'user' },
            session: { id: 's1', dataScope: { level: 'none', version: -1 } }
          }
        },
        async commitScope(sessionId, scope) {
          commits.push({ id: sessionId, ...(scope.tenantId ? { tenantId: scope.tenantId } : {}) })
          return { version: 1 }
        }
      },
      scopeAccessHandler
    })
    api.register({
      id: 'test.legacy.scope',
      method: 'GET',
      path: '/api/test/legacy-scope',
      access: { type: 'authenticated' },
      dataScope: { require: 'tenant' },
      handler: ({ context }) => ({ scope: context.scope, version: context.dataScope?.version })
    })
    const response = await server.inject({
      method: 'GET',
      url: '/api/test/legacy-scope',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
    })
    expect(response.statusCode).toBe(200)
    expect(response.json().data).toMatchObject({ scope: { type: 'tenant', tenantId: 't1' }, version: 1 })
    expect(commits).toEqual([{ id: 's1', tenantId: 't1' }])
    await server.close()
  })

  it('enforces optional workspace membership when the route asks for it', async () => {
    const handler = new ScopeAccessHandler({
      findTenant: async () => ({ status: 'ACTIVE' }),
      findMembership: async () => ({ id: 'm1', status: 'ACTIVE' }),
      findWorkspace: async () => ({ status: 'ACTIVE' })
    })
    await expect(
      handler.verify({
        principal: { id: 'u1', kind: 'user' },
        requested: { tenantId: 't1', workspaceId: 'w1' },
        required: 'workspace',
        workspaceMembership: true
      })
    ).rejects.toThrow(/RESOURCE.NOT_FOUND/)
    const allowed = new ScopeAccessHandler({
      findTenant: async () => ({ status: 'ACTIVE' }),
      findMembership: async () => ({ id: 'm1', status: 'ACTIVE' }),
      findWorkspace: async () => ({ status: 'ACTIVE' }),
      findWorkspaceMembership: async () => ({ id: 'wm1' })
    })
    await expect(
      allowed.verify({
        principal: { id: 'u1', kind: 'user' },
        requested: { tenantId: 't1', workspaceId: 'w1' },
        required: 'workspace',
        workspaceMembership: true
      })
    ).resolves.toMatchObject({ level: 'workspace', tenantId: 't1', workspaceId: 'w1' })
  })

  it('rejects a public route that declares a data-scope requirement', async () => {
    const { api, server } = await setup()
    expect(() =>
      api.register({
        id: 'test.scoped.public',
        method: 'GET',
        path: '/api/test/scoped-public',
        access: { type: 'public' },
        dataScope: { require: 'tenant' },
        handler: () => 'never'
      })
    ).toThrow(/public route/)
    await server.close()
  })

  it('ignores query scope parameters for every method and uses cookies instead', async () => {
    const { api, server } = await setup()
    for (const method of ['GET', 'POST'] as const) {
      api.register({
        id: `test.scope.${method.toLowerCase()}`,
        method,
        path: '/api/test/scope',
        access: { type: 'public' },
        handler: ({ context }) => context.scope
      })
    }
    const read = await server.inject({ method: 'GET', url: '/api/test/scope?tenantId=t1' })
    expect(read.json().data).toEqual({ type: 'none' })
    const write = await server.inject({ method: 'POST', url: '/api/test/scope?tenantId=t1' })
    expect(write.json().data).toEqual({ type: 'none' })
    const fromCookie = await server.inject({
      method: 'GET',
      url: '/api/test/scope?tenantId=t2',
      headers: { cookie: 'comlino_tenant=t1' }
    })
    expect(fromCookie.json().data).toEqual({ type: 'tenant', tenantId: 't1' })
    await server.close()
  })

  it('rejects an authorization object without the framework brand', async () => {
    const { api, server } = await setup(undefined, {
      authorizationPort: {
        async authorize({ context, resource }) {
          return { ...context, resource, policyVersion: '1', rowPredicate: { op: 'and', children: [] }, fields: {} } as unknown as AuthorizationContext
        }
      }
    })
    api.register({
      id: 'test.brand',
      method: 'GET',
      path: '/api/test/brand',
      access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
      handler: () => 'must-not-run'
    })
    const response = await server.inject({
      method: 'GET',
      url: '/api/test/brand',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
    })
    expect(response.statusCode).toBe(403)
    await server.close()
  })

  it('passes the scope narrowed by the authorization port to the handler', async () => {
    const scope = { type: 'workspace', tenantId: 't1', workspaceId: 'w1' } as const
    const { api, server } = await setup(undefined, {
      authorizationPort: {
        async authorize({ context, resource }) {
          return issueAuthorizationContext({ context: { ...context, scope }, resource, policyVersion: '1' })
        }
      }
    })
    api.register({
      id: 'test.narrowed-scope',
      method: 'GET',
      path: '/api/test/narrowed-scope',
      access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
      handler: ({ context }) => context.scope
    })
    try {
      const response = await server.inject({
        method: 'GET',
        url: '/api/test/narrowed-scope',
        headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
      })
      expect(response.statusCode).toBe(200)
      expect(response.json().data).toEqual(scope)
    } finally {
      await server.close()
    }
  })

  it('denies a scope the realm does not serve', async () => {
    // `defaultScopePolicy('portal')` clamps the *selected* scope: a portal token
    // cannot ask to be authorized in `system`, which is what would widen the set
    // of role bindings consulted.
    const { api, server } = await setup()
    api.register({
      id: 'test.scoped',
      method: 'GET',
      path: '/api/test/scoped',
      access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
      handler: () => 'ok'
    })
    const escalated = await server.inject({
      method: 'GET',
      url: '/api/test/scoped',
      headers: { authorization: 'Bearer user-1', 'x-comlino-scope': 'system' }
    })
    expect(escalated.statusCode).toBe(403)
    expect(escalated.json().code).toBe('SCOPE.ACCESS_DENIED')
    const tenantScoped = await server.inject({
      method: 'GET',
      url: '/api/test/scoped',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
    })
    expect(tenantScoped.statusCode).toBe(200)
    await server.close()
  })

  it('denies platform scope in the portal realm, which has no tenant boundary', async () => {
    // `mandatoryPredicate` returns an empty predicate for `platform`, and
    // `assertResourceScope` accepts platform as satisfying a tenant requirement.
    // Allowing a portal principal to select platform would therefore authorize it
    // with no tenant filter at all, so the realm policy rejects it outright.
    const { api, server } = await setup()
    api.register({
      id: 'test.platform',
      method: 'GET',
      path: '/api/test/platform',
      access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
      handler: () => 'ok'
    })
    const platform = await server.inject({
      method: 'GET',
      url: '/api/test/platform',
      headers: { authorization: 'Bearer user-1', 'x-comlino-scope': 'platform' }
    })
    expect(platform.statusCode).toBe(403)
    expect(platform.json().code).toBe('SCOPE.ACCESS_DENIED')
    await server.close()
  })

  it('does not let a custom scope policy widen the realm policy', async () => {
    const { api, server } = await setup(undefined, { scopePolicy: { allows: () => true } })
    try {
      api.register({
        id: 'test.custom-scope',
        method: 'GET',
        path: '/api/test/custom-scope',
        access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
        handler: () => ({ reached: true })
      })
      const authorization = 'Bearer user-1'
      for (const scope of ['system', 'platform']) {
        const result = await server.inject({
          method: 'GET', url: '/api/test/custom-scope', headers: { authorization, 'x-comlino-scope': scope }
        })
        expect(result.statusCode).toBe(403)
      }
      const allowed = await server.inject({
        method: 'GET', url: '/api/test/custom-scope', headers: { authorization, 'x-comlino-tenant': 't1' }
      })
      expect(allowed.statusCode).toBe(200)
    } finally {
      await server.close()
    }
  })

  it('clamps the selected scope to the ceiling bound to the credential', async () => {
    // A credential issued for one tenant must not be authorized in another, even
    // though both are "tenant" scope and the realm default would allow it.
    const { api, server } = await setup(undefined, {
      authProvider: {
        async authenticate(request) {
          const header = request.headers.authorization
          if ((Array.isArray(header) ? header[0] : header) !== 'Bearer scoped') return undefined
          return { id: 'scoped-user', kind: 'user', scopeKey: 'tenant:t1' }
        }
      }
    })
    api.register({
      id: 'test.ceiling',
      method: 'GET',
      path: '/api/test/ceiling',
      access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
      handler: () => 'ok'
    })
    const allowed = await server.inject({
      method: 'GET',
      url: '/api/test/ceiling',
      headers: { authorization: 'Bearer scoped', 'x-comlino-tenant': 't1' }
    })
    expect(allowed.statusCode).toBe(200)
    const outside = await server.inject({
      method: 'GET',
      url: '/api/test/ceiling',
      headers: { authorization: 'Bearer scoped', 'x-comlino-tenant': 't2' }
    })
    expect(outside.statusCode).toBe(403)
    await server.close()
  })

  it('defaults to anonymous and deny when ports are omitted', async () => {
    const { api, server } = await setup(undefined, { authProvider: undefined, authorizationPort: undefined })
    api.register({
      id: 'test.service',
      method: 'POST',
      path: '/api/test/service',
      access: { type: 'service', resource: 'test.service:sync' },
      handler: () => 'ok'
    })
    const response = await server.inject({ method: 'POST', url: '/api/test/service' })
    expect(response.statusCode).toBe(403)
    await server.close()
  })

  it('enforces authentication and never executes unauthorized handlers', async () => {
    const { api, server } = await setup()
    let executed = false
    api.register({
      id: 'test.auth',
      method: 'GET',
      path: '/api/test/auth',
      access: { type: 'authenticated' },
      handler: () => {
        executed = true
        return 'ok'
      }
    })
    const anonymous = await server.inject({ method: 'GET', url: '/api/test/auth' })
    expect(anonymous.statusCode).toBe(401)
    expect(executed).toBe(false)
    const authenticated = await server.inject({
      method: 'GET',
      url: '/api/test/auth',
      headers: { authorization: 'Bearer user-1' }
    })
    expect(authenticated.statusCode).toBe(200)
    expect(executed).toBe(true)
    await server.close()
  })

  it('authorizes resources with a forced tenant scope', async () => {    const { api, server } = await setup()
    api.register({
      id: 'test.resource',
      method: 'GET',
      path: '/api/test/resource',
      access: { type: 'resource', resource: 'test.customer:list', scope: 'tenant' },
      handler: ({ authorization }) => ({
        resource: authorization?.resource,
        predicate: authorization?.rowPredicate,
        token: 'must-not-leak'
      })
    })
    const response = await server.inject({
      method: 'GET',
      url: '/api/test/resource',
      headers: { authorization: 'Bearer user-1', 'x-comlino-tenant': 't1' }
    })
    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(body.data.resource).toBe('test.customer:list')
    expect(body.data.predicate).toEqual({ field: 'tenantId', op: 'eq', values: ['t1'] })
    expect(body.data.token).toBeUndefined()
    await server.close()
  })

  it('resolves the access policy of a page request, including dynamic segments', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.expr.list',
      method: 'GET',
      path: '/api/iam/roles',
      access: { type: 'resource', resource: 'iam.role:list', scope: 'tenant' },
      handler: () => 'ok'
    })
    api.register({
      id: 'test.expr.grant',
      method: 'PUT',
      path: '/api/iam/roles/:id/grants/keys',
      access: { type: 'resource', resource: 'iam.role:grant', scope: 'tenant' },
      handler: () => 'ok'
    })
    expect(api.accessOf('get', '/api/iam/roles')).toEqual({
      type: 'resource',
      resource: 'iam.role:list',
      scope: 'tenant'
    })
    // A page declares the URL with a DSL expression; the segment acts as a param.
    expect(api.accessOf('PUT', '/api/iam/roles/${state.roleId}/grants/keys')).toEqual({
      type: 'resource',
      resource: 'iam.role:grant',
      scope: 'tenant'
    })
    // Query strings never change which route a request hits.
    expect(api.accessOf('GET', '/api/iam/roles?page=2')).toMatchObject({ resource: 'iam.role:list' })
    expect(api.accessOf('GET', '/api/unknown')).toBeUndefined()
    await server.close()
  })

  it('rejects invalid input before the handler', async () => {
    const { api, server } = await setup()
    let executed = false
    api.register({
      id: 'test.validation',
      method: 'POST',
      path: '/api/test/validation',
      access: { type: 'public' },
      schema: {
        body: {
          type: 'object',
          required: ['name'],
          properties: { name: { type: 'string', minLength: 2 } },
          additionalProperties: false
        }
      },
      handler: () => {
        executed = true
        return true
      }
    })
    const response = await server.inject({
      method: 'POST',
      url: '/api/test/validation',
      payload: { name: 'x' }
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe('COMMON.VALIDATION_FAILED')
    expect(executed).toBe(false)
    expect(response.json().requestId).toBeTruthy()
    await server.close()
  })

  it('validates declared headers before the handler', async () => {
    const { api, server } = await setup()
    let executed = false
    api.register({
      id: 'test.headers',
      method: 'GET',
      path: '/api/test/headers',
      access: { type: 'public' },
      schema: {
        headers: {
          type: 'object',
          required: ['x-api-version'],
          properties: { 'x-api-version': { type: 'string', pattern: '^v[0-9]+$' } }
        }
      },
      handler: ({ headers }) => {
        executed = true
        return { version: headers['x-api-version'] }
      }
    })
    const invalid = await server.inject({ method: 'GET', url: '/api/test/headers' })
    expect(invalid.statusCode).toBe(400)
    expect(invalid.json().code).toBe('COMMON.VALIDATION_FAILED')
    expect(executed).toBe(false)
    const valid = await server.inject({
      method: 'GET',
      url: '/api/test/headers',
      headers: { 'x-api-version': 'v1' }
    })
    expect(valid.statusCode).toBe(200)
    expect(valid.json().data.version).toBe('v1')
    expect(executed).toBe(true)
    await server.close()
  })

  it('maps an invalid request timezone to a validation error', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.timezone',
      method: 'GET',
      path: '/api/test/timezone',
      access: { type: 'public' },
      handler: () => 'ok'
    })
    const response = await server.inject({
      method: 'GET',
      url: '/api/test/timezone',
      headers: { 'x-comlino-timezone': 'Not/AZone' }
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().code).toBe('COMMON.INVALID_ARGUMENT')
    await server.close()
  })

  it('returns health, readiness and JSON 404s', async () => {
    const { server } = await setup()
    const live = await server.inject({ method: 'GET', url: '/health/live' })
    expect(live.statusCode).toBe(200)
    expect(live.json()).toEqual({ status: 'ok' })
    const ready = await server.inject({ method: 'GET', url: '/health/ready' })
    expect(ready.statusCode).toBe(200)
    expect(ready.json().ready).toBe(true)
    const missing = await server.inject({ method: 'GET', url: '/api/does-not-exist' })
    expect(missing.statusCode).toBe(404)
    expect(missing.json().code).toBe('RESOURCE.NOT_FOUND')
    const apiRoot = await server.inject({ method: 'GET', url: '/api?probe=1' })
    expect(apiRoot.statusCode).toBe(404)
    expect(apiRoot.json().code).toBe('RESOURCE.NOT_FOUND')
    const assets = await server.inject({ method: 'GET', url: '/assets/app.js' })
    expect(assets.statusCode).toBe(404)
    expect(assets.headers['content-type']).toContain('text/plain')
    await server.close()
  })

  it('rejects failed CSRF verification with the standard error envelope', async () => {
    const { api, server } = await setup(undefined, { csrf: { verify: () => false } })
    api.register({
      id: 'test.csrf',
      method: 'POST',
      path: '/api/test/csrf',
      access: { type: 'public' },
      handler: () => 'must-not-run'
    })
    const response = await server.inject({
      method: 'POST',
      url: '/api/test/csrf',
      headers: { cookie: 'comlino_session=x' }
    })
    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({ success: false, code: 'AUTH.FORBIDDEN' })
    await server.close()
  })

  it('audits successful and failed operations', async () => {
    const { api, server, auditEvents, auditRecords } = await setup()
    api.register({
      id: 'test.audit',
      method: 'POST',
      path: '/api/test/audit',
      access: { type: 'public' },
      audit: {
        action: 'CREATE',
        resource: 'test.customer',
        targetId: 'body.id',
        captureFields: ['body.id', 'name'],
        recordFailure: true
      },
      handler: () => 'ok'
    })
    await server.inject({ method: 'POST', url: '/api/test/audit', payload: { id: 'c1', name: 'Acme' } })
    expect(auditEvents).toContain('ok:CREATE')
    expect(auditRecords[0]).toMatchObject({
      targetId: 'c1',
      detail: { 'body.id': 'c1', name: 'Acme' }
    })
    await server.close()
  })

  it('supports wildcard CORS without credentials and configurable CSP', async () => {
    const { api, server } = await setup(undefined, {
      config: config({
        host: '127.0.0.1',
        port: 0,
        cors: {
          enabled: true,
          origins: ['*'],
          credentials: false
        }
      }),
      csp: "default-src 'none'"
    })
    api.register({
      id: 'test.cors',
      method: 'GET',
      path: '/api/test/cors',
      access: { type: 'public' },
      handler: () => 'ok'
    })
    const response = await server.inject({
      method: 'GET',
      url: '/api/test/cors',
      headers: { origin: 'https://portal.example.com' }
    })
    expect(response.statusCode).toBe(200)
    expect(response.headers['access-control-allow-origin']).toBeTruthy()
    expect(response.headers['content-security-policy']).toBe("default-src 'none'")
    await server.close()
  })

  it('maps unknown errors without leaking internals', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.crash',
      method: 'GET',
      path: '/api/test/crash',
      access: { type: 'public' },
      handler: () => {
        throw new Error('database password=super-secret')
      }
    })
    const response = await server.inject({ method: 'GET', url: '/api/test/crash' })
    expect(response.statusCode).toBe(500)
    expect(response.json().code).toBe('SYSTEM.INTERNAL_ERROR')
    expect(response.body).not.toContain('super-secret')
    await server.close()
  })

  it('serves static assets and SPA fallback without exposing DSL', async () => {
    const root = await (await import('node:fs/promises')).mkdtemp(join((await import('node:os')).tmpdir(), 'comlino-static-'))
    const { mkdir, writeFile, rm } = await import('node:fs/promises')
    await mkdir(join(root, 'assets'), { recursive: true })
    await writeFile(join(root, 'index.html'), '<html>spa</html>')
    await writeFile(join(root, 'assets', 'app.js'), 'console.log(1)')
    const { server } = await setup({ root, spa: true, index: 'index.html' })
    try {
      const asset = await server.inject({ method: 'GET', url: '/assets/app.js' })
      expect(asset.statusCode).toBe(200)
      expect(asset.body).toContain('console.log')
      const root = await server.inject({ method: 'GET', url: '/', headers: { accept: 'text/html' } })
      expect(root.statusCode).toBe(200)
      expect(root.body).toContain('spa')
      const deep = await server.inject({ method: 'GET', url: '/some/deep/link', headers: { accept: 'text/html' } })
      expect(deep.statusCode).toBe(200)
      expect(deep.body).toContain('spa')
      const api = await server.inject({ method: 'GET', url: '/api/missing' })
      expect(api.statusCode).toBe(404)
      expect(api.json().code).toBe('RESOURCE.NOT_FOUND')
      const traversal = await server.inject({ method: 'GET', url: '/assets/../../package.json' })
      expect([400, 404]).toContain(traversal.statusCode)
    } finally {
      await server.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('encodes stream download filenames safely', async () => {
    const { api, server } = await setup()
    api.register({
      id: 'test.stream',
      method: 'GET',
      path: '/api/test/stream',
      access: { type: 'public' },
      responseMode: 'stream',
      handler: () => ({
        body: Readable.from(['hello']),
        contentType: 'text/plain',
        fileName: '客户 "report".txt'
      })
    })
    const response = await server.inject({ method: 'GET', url: '/api/test/stream' })
    expect(response.statusCode).toBe(200)
    expect(response.headers['content-disposition']).toContain("filename*=UTF-8''")
    expect(response.body).toBe('hello')
    await server.close()
  })

  it('supports native and SSE response modes', async () => {
    const { api, server } = await setup()
    const { SseChannel } = await import('@comlino/service')
    api.register({
      id: 'test.native',
      method: 'GET',
      path: '/api/test/native',
      access: { type: 'public' },
      responseMode: 'native',
      handler: () => ({ statusCode: 201, body: { ok: true } })
    })
    api.register({
      id: 'test.sse',
      method: 'GET',
      path: '/api/test/sse',
      access: { type: 'public' },
      responseMode: 'sse',
      handler: () => {
        const channel = new SseChannel()
        channel.push({ event: 'tick', data: { n: 1 } })
        channel.close()
        return channel
      }
    })
    const native = await server.inject({ method: 'GET', url: '/api/test/native' })
    expect(native.statusCode).toBe(201)
    expect(native.json()).toEqual({ ok: true })
    // Native responses are per-caller too (`/api/sitemap` carries the caller's
    // menus and permissions); without an explicit policy they must not be cached
    // by a shared proxy.
    expect(native.headers['cache-control']).toBe('no-store')

    const sse = await server.inject({ method: 'GET', url: '/api/test/sse' })
    expect(sse.statusCode).toBe(200)
    expect(sse.headers['content-type']).toContain('text/event-stream')
    expect(sse.headers['x-content-type-options']).toBe('nosniff')
    expect(sse.headers['x-request-id']).toBeTruthy()
    expect(sse.body).toContain('event: tick')
    await server.close()
  })
})

describe('development middleware', () => {
  type Next = (error?: unknown) => void
  type Handler = (request: unknown, response: unknown, next: Next) => void

  /** Records every URL the middleware chain observed. */
  function recorder(seen: string[], body = '<html>dev</html>'): Handler {
    return (request, response, _next) => {
      const req = request as { url?: string }
      seen.push(req.url ?? '')
      const res = response as { statusCode: number; setHeader(k: string, v: string): void; end(v: string): void }
      res.statusCode = 200
      res.setHeader('content-type', 'text/html')
      res.end(body)
    }
  }

  it('serves non-API paths and never shadows API routes', async () => {
    const seen: string[] = []
    const { api, server } = await setup(undefined, { middleware: [recorder(seen)] })
    api.register({
      id: 'test.ping',
      method: 'GET',
      path: '/api/ping',
      access: { type: 'public' },
      handler: () => ({ pong: true })
    })
    try {
      const dev = await server.inject({ method: 'GET', url: '/workspace', headers: { accept: 'text/html' } })
      expect(dev.statusCode).toBe(200)
      expect(seen).toEqual(['/workspace'])

      // API routes bypass the middleware entirely, both declared and unknown.
      const ping = await server.inject({ method: 'GET', url: '/api/ping' })
      expect(ping.json().data).toEqual({ pong: true })
      const missing = await server.inject({ method: 'GET', url: '/api/missing' })
      expect(missing.statusCode).toBe(404)

      // Packed module assets are framework-owned static mounts: the dev
      // frontend middleware must not answer them with the SPA shell.
      await server.inject({ method: 'GET', url: '/modules/example.demo/0.1.0/logo.svg' })
      expect(seen).toEqual(['/workspace'])
    } finally {
      await server.close()
    }
  })

  it('falls through to Fastify routes when middleware calls next', async () => {
    const seen: string[] = []
    const passThrough: Handler = (request, _response, next) => {
      seen.push((request as { url?: string }).url ?? '')
      next()
    }
    const { api, server } = await setup(undefined, { middleware: [passThrough] })
    api.register({
      id: 'test.health',
      method: 'GET',
      path: '/api/health-check',
      access: { type: 'public' },
      handler: () => 'ok'
    })
    try {
      expect((await server.inject({ method: 'GET', url: '/unknown', headers: { accept: 'text/html' } })).statusCode).toBe(404)
      expect(seen).toEqual(['/unknown'])
      expect((await server.inject({ method: 'GET', url: '/api/health-check' })).json().data).toBe('ok')
    } finally {
      await server.close()
    }
  })

  it('composes multiple middleware in order until one responds', async () => {
    const order: string[] = []
    const first: Handler = (_request, _response, next) => {
      order.push('first')
      next()
    }
    const second: Handler = (_request, response) => {
      order.push('second')
      const res = response as { statusCode: number; end(v: string): void }
      res.statusCode = 200
      res.end('from-second')
    }
    const third: Handler = (_request, _response, next) => {
      order.push('third')
      next()
    }
    const { server } = await setup(undefined, { middleware: [first, second, third] })
    try {
      const response = await server.inject({ method: 'GET', url: '/page', headers: { accept: 'text/html' } })
      expect(response.body).toBe('from-second')
      // The third handler never runs because the second terminated the chain.
      expect(order).toEqual(['first', 'second'])
    } finally {
      await server.close()
    }
  })

  it('propagates middleware errors through the unified error handler', async () => {
    const failing: Handler = (_request, _response, next) => next(new Error('middleware exploded'))
    const { server } = await setup(undefined, { middleware: [failing] })
    try {
      const response = await server.inject({ method: 'GET', url: '/page', headers: { accept: 'text/html' } })
      expect(response.statusCode).toBe(500)
      expect(response.body).not.toContain('middleware exploded')
    } finally {
      await server.close()
    }
  })

  it('exposes the shared Node listener for HMR attachment', async () => {
    const { server } = await setup()
    try {
      await server.prepare()
      expect(server.httpServer).toBeTruthy()
      expect(typeof server.httpServer.on).toBe('function')
    } finally {
      await server.close()
    }
  })
})

describe('module asset mounts', () => {
  it('serves each asset root under its own prefix', async () => {
    const { mkdir, writeFile, rm } = await import('node:fs/promises')
    const first = await (await import('node:fs/promises')).mkdtemp(join(tmpdir(), 'comlino-asset-a-'))
    const second = await (await import('node:fs/promises')).mkdtemp(join(tmpdir(), 'comlino-asset-b-'))
    await mkdir(join(first, 'i18n'), { recursive: true })
    await writeFile(join(first, 'i18n', 'zh-CN.yaml'), 'title: 个人资料\n')
    await writeFile(join(second, 'logo.svg'), '<svg/>')
    const { server } = await setup(undefined, {
      assets: [
        { prefix: '/modules/pactor-app-profile/0.1.0', root: first },
        { prefix: '/modules/pactor-app-order/0.2.0', root: second }
      ]
    })
    try {
      const translation = await server.inject({ method: 'GET', url: '/modules/pactor-app-profile/0.1.0/i18n/zh-CN.yaml' })
      expect(translation.statusCode).toBe(200)
      expect(translation.body).toContain('个人资料')

      const logo = await server.inject({ method: 'GET', url: '/modules/pactor-app-order/0.2.0/logo.svg' })
      expect(logo.statusCode).toBe(200)
      expect(logo.body).toBe('<svg/>')

      expect((await server.inject({ method: 'GET', url: '/modules/pactor-app-profile/0.1.0/missing.txt' })).statusCode).toBe(404)
      expect((await server.inject({ method: 'GET', url: '/modules/unknown/1.0.0/logo.svg' })).statusCode).toBe(404)
    } finally {
      await server.close()
      await rm(first, { recursive: true, force: true })
      await rm(second, { recursive: true, force: true })
    }
  })

  it('keeps the SPA fallback from swallowing asset paths', async () => {
    const { mkdir, writeFile, rm } = await import('node:fs/promises')
    const client = await (await import('node:fs/promises')).mkdtemp(join(tmpdir(), 'comlino-spa-'))
    const modules = await (await import('node:fs/promises')).mkdtemp(join(tmpdir(), 'comlino-mod-'))
    await writeFile(join(client, 'index.html'), '<html>app</html>')
    await writeFile(join(modules, 'app.css'), '.a{}')
    const { server } = await setup(
      { root: client, spa: true, index: 'index.html' },
      { assets: [{ prefix: '/modules/m/1.0.0', root: modules }] }
    )
    try {
      const css = await server.inject({ method: 'GET', url: '/modules/m/1.0.0/app.css', headers: { accept: 'text/html' } })
      expect(css.statusCode).toBe(200)
      expect(css.body).toBe('.a{}')

      const missing = await server.inject({ method: 'GET', url: '/modules/m/1.0.0/gone.css', headers: { accept: 'text/html' } })
      expect(missing.statusCode).toBe(404)
      expect(missing.body).not.toContain('app')

      const deep = await server.inject({ method: 'GET', url: '/some/deep/link', headers: { accept: 'text/html' } })
      expect(deep.body).toContain('app')
    } finally {
      await server.close()
      await rm(client, { recursive: true, force: true })
      await rm(modules, { recursive: true, force: true })
    }
  })

  it('rejects a root asset prefix', async () => {
    await expect(
      setup(undefined, { assets: [{ prefix: '/', root: tmpdir() }] })
    ).rejects.toThrow(/must not be the site root/)
  })
})
